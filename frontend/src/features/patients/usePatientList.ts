import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { listBranches } from '@/api/branches';
import {
  listPatients,
  type LastVisitWithin,
  type PatientQuery,
  type PatientSort,
  type PatientStatus,
} from '@/api/patients';
import type { MenuOption } from '@/components/OptionMenu';
import { useDebounced } from '@/lib/useDebounced';

export const PAGE_SIZES = [10, 25, 50, 100];

// Branch is a multi-select with an explicit "all" choice. It replaces the specific picks, and a
// specific pick drops it. Picking it and picking nothing both mean no limit. Status works the same
// way (the server matches any of the picked statuses). Last visit and Sort take one choice each:
// the visit ranges overlap, and a list has only one order.
const ALL_BRANCHES = 'all';
const ANY_STATUS = 'any';
const ANY_TIME = 'any';

const STATUS_OPTIONS: MenuOption[] = [
  { value: ANY_STATUS, label: 'Any status' },
  { value: 'has_balance', label: 'Has balance' },
  { value: 'overdue_recall', label: 'Overdue recall' },
  { value: 'due_today', label: 'Due today' },
];
const VISIT_OPTIONS: MenuOption[] = [
  { value: ANY_TIME, label: 'Any time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];
const SORT_OPTIONS: { value: PatientSort; label: string }[] = [
  { value: 'recent', label: 'Recently visited' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'balance', label: 'Highest balance' },
  { value: 'next_recall', label: 'Next recall' },
];
const labelOf = (options: MenuOption[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

// "MRB Optical Clinic Pasay" -> "Pasay".
const place = (name: string) => /(\S+)$/.exec(name)?.[1] ?? name;

// Everything the patient list does: search, filters, sorting and paging, all done by the server
// (GET /patients). The page only draws it. Filters start empty; within one filter the picks are
// "any of these" and the filters then narrow each other.
export function usePatientList(q: string) {
  const [branches, setBranches] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [visit, setVisit] = useState<string | null>(null);
  const [sort, setSort] = useState<PatientSort | null>(null);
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
  const { data: allBranches = [] } = useQuery({ queryKey: ['branches'], queryFn: listBranches });
  const picked = branches.filter((b) => b !== ALL_BRANCHES);
  const pickedStatuses = statuses.filter((s) => s !== ANY_STATUS);
  // The API filters by one home branch; picking every branch is the same as no filter.
  const homeBranchId = picked.length === 1 ? picked[0] : undefined;

  const query: PatientQuery = {
    search: searched || undefined,
    homeBranchId,
    lastVisit: visit && visit !== ANY_TIME ? (visit as LastVisitWithin) : undefined,
    status: pickedStatuses.length ? (pickedStatuses as PatientStatus[]) : undefined,
    // Newest visit first until a sort is picked.
    sort: sort ?? 'recent',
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

  // Ticking the "all" choice clears the specific picks; ticking a specific one drops "all".
  const withAll =
    (selected: string[], all: string, set: (v: string[]) => void) => (next: string[]) =>
      change(set)(
        next.includes(all) && !selected.includes(all) ? [all] : next.filter((v) => v !== all),
      );

  return {
    shown: result.data?.items ?? [],
    total,
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
    page: Math.min(page, pageCount - 1),
    pageCount,
    pageSize,
    setPage,
    setPageSize: change(setPageSize),

    // A Sort by pick counts too: "Clear all" puts the list back the way it opened.
    filtering: branches.length > 0 || statuses.length > 0 || visit !== null || sort !== null,
    clearAll: () => {
      setBranches([]);
      setStatuses([]);
      setVisit(null);
      setSort(null);
      setPage(0);
    },

    branch: {
      summary: branches.includes(ALL_BRANCHES)
        ? 'All branches'
        : allBranches
            .filter((b) => branches.includes(b.id))
            .map((b) => place(b.name))
            .join(', ') || null,
      active: picked.length > 0,
      options: [
        { value: ALL_BRANCHES, label: 'All branches' },
        ...allBranches.map((b) => ({ value: b.id, label: place(b.name) })),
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
      summary: visit ? labelOf(VISIT_OPTIONS, visit) : null,
      active: visit !== null && visit !== ANY_TIME,
      options: VISIT_OPTIONS,
      selected: visit ? [visit] : [],
      onChange: ([v]: string[]) => change(setVisit)(v ?? null),
    },
    sort: {
      summary: sort ? labelOf(SORT_OPTIONS, sort) : null,
      active: sort !== null,
      options: SORT_OPTIONS,
      selected: sort ? [sort] : [],
      onChange: ([v]: string[]) => change(setSort)((v as PatientSort | undefined) ?? null),
    },
  };
}

// How many patient files there are in all, for the page heading ("1,248 patients").
export function usePatientCount(): number | undefined {
  const { data } = useQuery({
    queryKey: ['patients', 'count'],
    queryFn: () => listPatients({ page: 1, pageSize: 1 }),
  });
  return data?.total;
}
