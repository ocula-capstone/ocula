import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { listCompanies } from '@/api/companies';
import {
  listPatients,
  type LastVisitWithin,
  type PatientQuery,
  type PatientSort,
  type PatientStatus,
} from '@/api/patients';
import type { MenuOption } from '@/components/OptionMenu';
import { useBranches } from '@/features/branches/branchContext';
import { groupRows, thenBy, widestVisit } from '@/features/patients/rules';
import { branchPlace } from '@/lib/branchName';
import { manilaToday } from '@/lib/dates';
import { useDebounced } from '@/lib/useDebounced';

export const PAGE_SIZES = [10, 25, 50, 100];
// Walk-in: no company on the file (front desk or online sign-up); Company: an employer's patient
// (field work). The list opens on Walk-in.
export const PATIENT_KINDS = ['Walk-in', 'Company'];

// Branch is a multi-select with an explicit "all" choice. It replaces the specific picks, and a
// specific pick drops it. Picking it and picking nothing both mean no limit. Status and Last visit
// work the same way (any of the picked statuses; the visit ranges sit inside each other, so several
// picks cover the widest). Sort by takes several picks too: the first orders the list, the next
// ones break its ties, in the order they were picked.
const ALL_BRANCHES = 'all';
const ANY_STATUS = 'any';
const ANY_TIME = 'any';
const ANY_LOGIN = 'any';
const ALL_COMPANIES = 'all';

const STATUS_LABELS: Record<PatientStatus, string> = {
  has_balance: 'Has balance',
  overdue_recall: 'Overdue recall',
  due_today: 'Due today',
};
const VISIT_LABELS: Record<LastVisitWithin, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};
const LOGIN_LABELS = { yes: 'Has app login', no: 'No app login' };
const SORT_LABELS: Record<PatientSort, string> = {
  recent: 'Recently visited',
  name: 'Name A–Z',
  balance: 'Highest balance',
  next_recall: 'Next recall',
};
// The menus hand back plain strings; this narrows one to a value the API knows.
const isOneOf = <K extends string>(labels: Record<K, string>, v: string | null): v is K =>
  v !== null && Object.hasOwn(labels, v);
const toOptions = (labels: Record<string, string>): MenuOption[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

const STATUS_OPTIONS = [{ value: ANY_STATUS, label: 'Any status' }, ...toOptions(STATUS_LABELS)];
const VISIT_OPTIONS = [{ value: ANY_TIME, label: 'Any time' }, ...toOptions(VISIT_LABELS)];
const LOGIN_OPTIONS = [{ value: ANY_LOGIN, label: 'Any' }, ...toOptions(LOGIN_LABELS)];
const SORT_OPTIONS = toOptions(SORT_LABELS);
const labelOf = (options: MenuOption[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

// Everything the patient list does: search, filters, sorting and paging, all done by the server
// (GET /patients). The page only draws it. Filters start empty; within one filter the picks are
// "any of these" and the filters then narrow each other.
export function usePatientList(q: string) {
  const [branches, setBranches] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [visits, setVisits] = useState<string[]>([]);
  const [sorts, setSorts] = useState<string[]>([]);
  const [logins, setLogins] = useState<string[]>([]);
  const [kind, setKind] = useState('Walk-in');
  const [companies, setCompanies] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(0);

  // Every change of filter, sort or page size starts again from the first page.
  const change =
    <T>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(0);
    };

  // The server searches once typing pauses, not on every key (a ?q= link searches at once).
  const searched = useDebounced(q.trim(), 300);
  // A new search starts again from the first page too.
  const [pageQ, setPageQ] = useState(searched);
  if (pageQ !== searched) {
    setPageQ(searched);
    setPage(0);
  }

  // Patients belong to both branches, so every branch is offered whoever is signed in.
  const { data: allBranches = [] } = useBranches();
  const picked = branches.filter((b) => b !== ALL_BRANCHES);
  const pickedStatuses = statuses.filter((s) => isOneOf(STATUS_LABELS, s));
  const pickedVisits = visits.filter((v) => isOneOf(VISIT_LABELS, v));
  const pickedSorts = sorts.filter((v) => isOneOf(SORT_LABELS, v));
  const pickedLogins = logins.filter((v) => isOneOf(LOGIN_LABELS, v));
  // Both picked is the same as neither: no limit.
  const hasAccount = pickedLogins.length === 1 ? pickedLogins[0] === 'yes' : undefined;
  // shortcut: the API takes one homeBranchId, so both branches sends none and patients with no home
  // branch show too; send both once GET /patients accepts several.
  const homeBranchId = picked.length === 1 ? picked[0] : undefined;
  // The Company filter shows on the Company tab only; one company at a time, as the API takes.
  const companyList = useQuery({
    queryKey: ['companies', ''],
    queryFn: () => listCompanies(''),
    enabled: kind === 'Company',
  }).data;
  const companyId = kind === 'Company' && companies[0] !== ALL_COMPANIES ? companies[0] : undefined;

  const query: PatientQuery = {
    search: searched || undefined,
    homeBranchId,
    lastVisit: widestVisit(pickedVisits),
    status: pickedStatuses.length ? pickedStatuses : undefined,
    // Newest visit first until a sort is picked.
    sort: pickedSorts[0] ?? 'recent',
    hasAccount,
    // A search looks through both tabs, so a ?q= link finds a company patient too.
    hasCompany: searched ? undefined : kind === 'Company',
    companyId,
    page: page + 1,
    pageSize,
  };
  // The rows already on screen stay while the next page or filter loads.
  const result = useQuery({
    queryKey: ['patients', query],
    queryFn: () => listPatients(query),
    placeholderData: keepPreviousData,
  });

  const total = result.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // The list can shrink under the page being viewed (patients removed elsewhere): move to the new
  // last page instead of showing an empty one.
  if (result.data && !result.isPlaceholderData && page > pageCount - 1) setPage(pageCount - 1);

  // Ticking the "all" choice clears the specific picks; ticking a specific one drops "all".
  const withAll =
    (selected: string[], all: string, set: (v: string[]) => void) => (next: string[]) =>
      change(set)(
        next.includes(all) && !selected.includes(all) ? [all] : next.filter((v) => v !== all),
      );

  return {
    // Ties broken by the later sorts, then grouped by any filter with several picks.
    shown: groupRows(thenBy(result.data?.items ?? [], pickedSorts), {
      branches: allBranches.filter((b) => picked.includes(b.id)).map((b) => b.name),
      statuses: pickedStatuses,
      visits: pickedVisits,
      today: manilaToday(),
    }),
    total,
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
    page: Math.min(page, pageCount - 1),
    pageCount,
    pageSize,
    setPage,
    setPageSize: change(setPageSize),
    kind,
    setKind: change(setKind),

    // A Sort by pick counts too: "Clear all" puts the list back the way it opened.
    filtering:
      branches.length > 0 ||
      statuses.length > 0 ||
      visits.length > 0 ||
      sorts.length > 0 ||
      logins.length > 0 ||
      companies.length > 0,
    clearAll: () => {
      setBranches([]);
      setStatuses([]);
      setVisits([]);
      setSorts([]);
      setLogins([]);
      setCompanies([]);
      setPage(0);
    },

    branch: {
      summary: branches.includes(ALL_BRANCHES)
        ? 'All branches'
        : allBranches
            .filter((b) => branches.includes(b.id))
            .map((b) => branchPlace(b.name))
            .join(', ') || null,
      active: picked.length > 0,
      options: [
        { value: ALL_BRANCHES, label: 'All branches' },
        ...allBranches.map((b) => ({ value: b.id, label: branchPlace(b.name) })),
      ],
      selected: branches,
      onChange: withAll(branches, ALL_BRANCHES, setBranches),
    },
    status: {
      summary: statuses.includes(ANY_STATUS)
        ? 'Any status'
        : pickedStatuses.map((s) => labelOf(STATUS_OPTIONS, s)).join(', ') || null,
      active: pickedStatuses.length > 0,
      options: STATUS_OPTIONS,
      selected: statuses,
      onChange: withAll(statuses, ANY_STATUS, setStatuses),
    },
    visit: {
      summary: visits.includes(ANY_TIME)
        ? 'Any time'
        : pickedVisits.map((v) => labelOf(VISIT_OPTIONS, v)).join(', ') || null,
      active: pickedVisits.length > 0,
      options: VISIT_OPTIONS,
      selected: visits,
      onChange: withAll(visits, ANY_TIME, setVisits),
    },
    login: {
      summary: logins.includes(ANY_LOGIN)
        ? 'Any'
        : pickedLogins.map((v) => labelOf(LOGIN_OPTIONS, v)).join(', ') || null,
      active: pickedLogins.length > 0,
      options: LOGIN_OPTIONS,
      selected: logins,
      onChange: withAll(logins, ANY_LOGIN, setLogins),
    },
    company: {
      summary:
        companies[0] === ALL_COMPANIES
          ? 'All companies'
          : (companyList?.find((c) => c.id === companyId)?.name ?? null),
      active: companyId !== undefined,
      options: [
        { value: ALL_COMPANIES, label: 'All companies' },
        ...(companyList ?? []).map((c) => ({ value: c.id, label: c.name })),
      ],
      selected: companies,
      onChange: change(setCompanies),
    },
    sort: {
      // "Highest balance, then Name A–Z"
      summary: pickedSorts.map((v) => labelOf(SORT_OPTIONS, v)).join(', then ') || null,
      active: pickedSorts.length > 0,
      options: SORT_OPTIONS,
      selected: sorts,
      onChange: change(setSorts),
    },
  };
}

// The first few patients matching a typed name, phone or P-number (the booking window's search),
// asked once typing pauses. Nothing is asked while the box is empty.
export function usePatientSearch(q: string) {
  const searched = useDebounced(q.trim(), 300);
  const result = useQuery({
    queryKey: ['patients', 'search', searched],
    queryFn: () => listPatients({ search: searched, sort: 'name', page: 1, pageSize: 5 }),
    enabled: searched !== '',
  });
  return {
    matches: result.data?.items ?? [],
    // True until the server answers for what is typed now (so "No patient found" never flashes).
    searching: q.trim() !== '' && (q.trim() !== searched || result.isFetching),
    error: result.error,
  };
}

// The five patients seen most recently, both branches (the doctor's dashboard).
export const useRecentPatients = () =>
  useQuery({
    queryKey: ['patients', 'recent'],
    queryFn: () => listPatients({ page: 1, pageSize: 5, sort: 'recent' }),
    select: (page) => page.items,
  });

// How many patient files there are in all, for the page heading ("1,248 patients").
export const usePatientCount = () =>
  useQuery({
    queryKey: ['patients', 'count'],
    queryFn: () => listPatients({ page: 1, pageSize: 1 }),
    select: (page) => page.total,
  });
