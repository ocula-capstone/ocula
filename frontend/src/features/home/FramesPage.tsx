import { useState } from 'react';
import { Link } from 'react-router';
import { primaryButton } from '@/components/buttons';
import { EmptyState } from '@/components/EmptyState';
import { FilterField } from '@/components/FilterField';
import { OptionMenu } from '@/components/OptionMenu';
import { PanelData } from '@/components/Panel';
import { FilterSearch } from '@/components/SearchBox';
import { StatusBadge } from '@/components/Status';
import { PublicPage } from '@/features/home/PublicPage';
import { useFrames } from '@/features/home/useCatalog';
import { branchPlace } from '@/lib/branchName';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/search';
import type { PublicFrame } from '@/types/clinic';

// One filter menu: "All …" (value '') and each value found in the frames.
function Filter({
  label,
  all,
  values,
  picked,
  onPick,
}: {
  label: string;
  all: string;
  values: { value: string; label: string }[];
  picked: string;
  onPick: (value: string) => void;
}) {
  const options = [{ value: '', label: all }, ...values];
  return (
    <FilterField label={label}>
      <OptionMenu
        field
        label={label}
        summary={options.find((o) => o.value === picked)?.label ?? all}
        active={picked !== ''}
        options={options}
        selected={[picked]}
        onChange={([v = '']) => onPick(v)}
      />
    </FilterField>
  );
}

// Each distinct non-empty value, sorted, as menu options.
const valuesOf = (frames: PublicFrame[], of: (f: PublicFrame) => string | null) =>
  [...new Set(frames.map(of).filter((v): v is string => !!v))]
    .sort()
    .map((v) => ({ value: v, label: v }));

export function FramesPage() {
  const { frames, ...load } = useFrames();
  const [search, setSearch] = useState('');
  const [shape, setShape] = useState('');
  const [color, setColor] = useState('');
  const [branch, setBranch] = useState('');

  const branches = [
    ...new Map(frames.flatMap((f) => f.branches).map((b) => [b.id, branchPlace(b.name)])),
  ].map(([value, label]) => ({ value, label }));
  const shown = frames.filter(
    (f) =>
      matchesSearch(search, f.name) &&
      (!shape || f.shape === shape) &&
      (!color || f.color === color) &&
      (!branch || f.branches.some((b) => b.id === branch && b.inStock)),
  );

  return (
    <PublicPage title="Frames" description="Frames at our branches, and where each is in stock.">
      <Link to="/book" className={primaryButton}>
        Book an eye exam
      </Link>
      <section
        aria-label="Find frames"
        className="rounded-2xl border border-line bg-surface p-4 lg:p-5"
      >
        <FilterSearch
          label="Search frames"
          placeholder="Search by name or brand…"
          value={search}
          onChange={setSearch}
        />
        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-3 lg:gap-x-4">
          <Filter
            label="Shape"
            all="All shapes"
            values={valuesOf(frames, (f) => f.shape)}
            picked={shape}
            onPick={setShape}
          />
          <Filter
            label="Colour"
            all="All colours"
            values={valuesOf(frames, (f) => f.color)}
            picked={color}
            onPick={setColor}
          />
          <Filter
            label="Branch"
            all="All branches"
            values={branches}
            picked={branch}
            onPick={setBranch}
          />
        </div>
      </section>
      <PanelData {...load}>
        {shown.length === 0 ? (
          <EmptyState
            title={frames.length ? 'No frames match' : 'No frames yet'}
            description={
              frames.length ? 'Try another search or filter.' : 'Frames will appear here.'
            }
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((f) => {
              const inStock = f.branches.filter((b) => b.inStock);
              return (
                <li key={f.id} className="rounded-2xl border border-line bg-surface p-4">
                  <p className="font-semibold text-ink">{f.name}</p>
                  <p className="mt-1 text-sm text-subtle">
                    {[f.shape, f.color, f.material].filter(Boolean).join(' · ')}
                  </p>
                  <p className="mt-2 font-semibold text-ink tabular-nums">{formatPeso(f.price)}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {inStock.length ? (
                      inStock.map((b) => (
                        <StatusBadge key={b.id} tone="success">
                          In stock at {branchPlace(b.name)}
                        </StatusBadge>
                      ))
                    ) : (
                      <StatusBadge tone="neutral">Out of stock</StatusBadge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </PanelData>
    </PublicPage>
  );
}
