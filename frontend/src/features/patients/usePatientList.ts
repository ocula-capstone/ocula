import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  listPatients,
  type LastVisitWithin,
  type PatientQuery,
  type PatientSort,
  type PatientStatus,
  getMyPatient,
  getPatientHistory,
  resetPatientPassword,
  updateMyDetails,
  type MyDetails,
} from '@/api/patients';
import { useBranches } from '@/features/branches/branchContext';
import { useCompanies } from '@/features/companies/useCompanies';
import { allOrSome, groupRows, thenBy, widestVisit } from '@/features/patients/rules';
import { branchPlace } from '@/lib/format';
import { manilaToday } from '@/lib/dates';
import { loadOf, useDebounced } from '@/lib/useRefresh';

export const PAGE_SIZES = [10, 25, 50, 100];
// Walk-in: no company on the file (front desk or online sign-up); Company: an employer's patient
// (field work). The list opens on Walk-in.
export const PATIENT_KINDS = ['Walk-in', 'Company'];

// Branch, Status, Last visit and App login each have an "all"/"any" choice (see allOrSome); several
// visit ranges cover the widest. Sort by takes several picks: the first orders the list, the next
// break its ties, in the order they were picked.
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
const toOptions = <K extends string>(labels: Record<K, string>) =>
  (Object.entries(labels) as [K, string][]).map(([value, label]) => ({ value, label }));
const SORT_OPTIONS = toOptions(SORT_LABELS);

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
  // The one company picked on the Company tab ('' for none).
  const [company, setCompany] = useState('');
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
  const branch = allOrSome(
    { value: 'all', label: 'All branches' },
    allBranches.map((b) => ({ value: b.id, label: branchPlace(b.name) })),
    branches,
  );
  const status = allOrSome(
    { value: 'any', label: 'Any status' },
    toOptions(STATUS_LABELS),
    statuses,
  );
  const visit = allOrSome({ value: 'any', label: 'Any time' }, toOptions(VISIT_LABELS), visits);
  const login = allOrSome({ value: 'any', label: 'Any' }, toOptions(LOGIN_LABELS), logins);
  const pickedSorts = sorts.filter((v): v is PatientSort => Object.hasOwn(SORT_LABELS, v));
  // Both picked is the same as neither: no limit.
  const hasAccount = login.picked.length === 1 ? login.picked[0] === 'yes' : undefined;
  // The Company filter shows on the Company tab only; one company at a time, as the API takes.
  const { companies } = useCompanies('');
  const companyId =
    kind === 'Company' && company && company !== ALL_COMPANIES ? company : undefined;

  const query: PatientQuery = {
    search: searched || undefined,
    homeBranchId: branch.picked.length ? branch.picked : undefined,
    lastVisit: widestVisit(visit.picked),
    status: status.picked.length ? status.picked : undefined,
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

  // One filter menu's props: its summary and choices, and a pick that starts from page 1.
  const menu = ({ next, ...shown }: ReturnType<typeof allOrSome>, set: (v: string[]) => void) => ({
    ...shown,
    onChange: (v: string[]) => change(set)(next(v)),
  });

  return {
    // Ties broken by the later sorts, then grouped by any filter with several picks.
    shown: groupRows(thenBy(result.data?.items ?? [], pickedSorts), {
      branches: allBranches.filter((b) => branch.picked.includes(b.id)).map((b) => b.name),
      statuses: status.picked,
      visits: visit.picked,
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
      company !== '',
    clearAll: () => {
      setBranches([]);
      setStatuses([]);
      setVisits([]);
      setSorts([]);
      setLogins([]);
      setCompany('');
      setPage(0);
    },

    branch: menu(branch, setBranches),
    status: menu(status, setStatuses),
    visit: menu(visit, setVisits),
    login: menu(login, setLogins),
    company: {
      summary:
        company === ALL_COMPANIES
          ? 'All companies'
          : (companies.find((c) => c.id === companyId)?.name ?? null),
      active: companyId !== undefined,
      options: [
        { value: ALL_COMPANIES, label: 'All companies' },
        ...companies.map((c) => ({ value: c.id, label: c.name })),
      ],
      selected: company ? [company] : [],
      onChange: change((picked: string[]) => setCompany(picked[0] ?? '')),
    },
    sort: {
      // "Highest balance, then Name A–Z"
      summary: pickedSorts.map((v) => SORT_LABELS[v]).join(', then ') || null,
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
export function useRecentPatients() {
  const result = useQuery({
    queryKey: ['patients', 'recent'],
    queryFn: () => listPatients({ page: 1, pageSize: 5, sort: 'recent' }),
  });
  return { patients: result.data?.items, ...loadOf(result) };
}

// How many patient files there are in all, for the page heading ("1,248 patients").
export const usePatientCount = () =>
  useQuery({
    queryKey: ['patients', 'count'],
    queryFn: () => listPatients({ page: 1, pageSize: 1 }),
    select: (page) => page.total,
  });

// One patient's record. Under ['patients'], so every save that touches a patient (an edit, a
// booking, a recall, a final exam) refreshes it along with the patient list.
export const usePatientProfile = (id: string) =>
  useQuery({
    queryKey: ['patients', id, 'history'],
    queryFn: () => getPatientHistory(id),
    // Nothing is asked while no patient is chosen (a new order before its patient).
    enabled: id !== '',
    // The server logs every read as a record view: only opening it or a change reloads it.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

// The signed-in patient's own file (number and details), shared by the dashboard and Settings.
export function useMyPatient() {
  const result = useQuery({ queryKey: ['patients', 'mine'], queryFn: getMyPatient });
  return { patient: result.data, ...loadOf(result) };
}

// Saves the patient's own address and occupation (PATCH /me/patient), writing the saved file back
// where useMyPatient reads it.
export function useSaveMyDetails() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: MyDetails) => updateMyDetails(changes),
    onSuccess: (saved) => queryClient.setQueryData(['patients', 'mine'], saved),
  });
}

// A new one-time password for the patient's login (the patient is signed out). `data` holds it once
// made, to show the desk.
export const useResetPassword = (id: string) =>
  useMutation({ mutationFn: () => resetPatientPassword(id) });
