import { useState } from 'react';
import { ApiError, errorMessage, fieldErrors } from '@/api/client';
import type { NewProduct, ProductDetails } from '@/api/inventory';
import { outlineButton, primaryButton } from '@/components/buttons';
import { ErrorState, Loading } from '@/components/EmptyState';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { itemReady, keepsStock, seesCost } from '@/features/inventory/rules';
import { useProductDetails, useRemoveItem, useSaveItem } from '@/features/inventory/useInventory';
import { CATEGORY_LABEL } from '@/lib/format';
import type { ProductCategory } from '@/types/clinic';

// The kinds an item can be, in the order the desk thinks of them.
const KINDS: ProductCategory[] = [
  'frame',
  'shades',
  'contact_lens',
  'solution',
  'accessory',
  'lens',
  'service',
];
const FRAME_FIELDS = [
  ['frameModel', 'Model'],
  ['frameColor', 'Colour'],
  ['frameSize', 'Size (e.g. 52-18-140)'],
  ['frameMaterial', 'Material'],
  ['frameShape', 'Shape'],
] as const;

type Typed = Record<
  'sku' | 'name' | 'brand' | 'price' | 'cost' | 'stock' | (typeof FRAME_FIELDS)[number][0],
  string
>;

// An item being edited: its details are loaded first.
export function EditItemModal({ productId, onClose }: { productId: string; onClose: () => void }) {
  const { data, error, refetch } = useProductDetails(productId);
  if (data) return <ItemModal editing={data} onClose={onClose} />;
  return (
    <Modal title="Edit item" onClose={onClose}>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <Loading>Loading the item…</Loading>
      )}
    </Modal>
  );
}

// A new item for the price list, or one being edited: what it is, its SKU and selling price, the
// buying cost (admins and doctors only), the frame details for frames and shades, and for a new one
// how many are on the shelf here now. Lenses and services have no shelf stock (lenses are made for
// each order). An item's kind cannot change; Remove takes it off sale. Mount it only while open.
export function ItemModal({ editing, onClose }: { editing?: ProductDetails; onClose: () => void }) {
  const { user } = useAuth();
  const { current } = useBranch();
  const showCost = seesCost(user?.role);
  const [category, setCategory] = useState<ProductCategory>(editing?.category ?? 'frame');
  const [typed, setTyped] = useState<Typed>({
    sku: editing?.sku ?? '',
    name: editing?.name ?? '',
    brand: editing?.brand ?? '',
    price: editing ? String(editing.price) : '',
    cost: editing?.cost != null ? String(editing.cost) : '',
    stock: '',
    frameModel: editing?.frameModel ?? '',
    frameColor: editing?.frameColor ?? '',
    frameSize: editing?.frameSize ?? '',
    frameMaterial: editing?.frameMaterial ?? '',
    frameShape: editing?.frameShape ?? '',
  });
  const add = useSaveItem();
  const remove = useRemoveItem();
  const [confirming, setConfirming] = useState(false);
  const fields = fieldErrors(add.error);
  const skuTaken = add.error instanceof ApiError && add.error.code === 'sku_taken';
  const framed = category === 'frame' || category === 'shades';
  // A new shelf item takes its starting stock here.
  const stocked = !editing && keepsStock(category);
  const field = (key: keyof Typed) => ({
    name: `item-${key}`,
    value: typed[key],
    onChange: (e: { target: { value: string } }) =>
      setTyped((t) => ({ ...t, [key]: e.target.value })),
  });
  const text = (v: string) => v.trim() || null;
  const ready = itemReady(stocked ? typed : { ...typed, stock: '' });

  return (
    <Modal
      title={editing ? 'Edit item' : 'Add item'}
      description={
        editing
          ? `${editing.sku} · ${CATEGORY_LABEL[editing.category]}`
          : stocked && current
            ? `Starting stock goes to ${current.name}.`
            : undefined
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const product: NewProduct = {
            sku: typed.sku.trim().toUpperCase(),
            name: typed.name.trim(),
            category,
            brand: text(typed.brand),
            price: Number(typed.price),
            // Only who sees the cost sends it (null clears it); the server refuses it from staff.
            cost: showCost ? (typed.cost.trim() ? Number(typed.cost) : null) : undefined,
            frameModel: framed ? text(typed.frameModel) : null,
            frameColor: framed ? text(typed.frameColor) : null,
            frameSize: framed ? text(typed.frameSize) : null,
            frameMaterial: framed ? text(typed.frameMaterial) : null,
            frameShape: framed ? text(typed.frameShape) : null,
          };
          add.mutate(
            { editing, product, startingStock: stocked ? Number(typed.stock || 0) : 0 },
            { onSuccess: onClose },
          );
        }}
      >
        <FormError
          message={
            add.error && !skuTaken
              ? errorMessage(add.error)
              : remove.error
                ? errorMessage(remove.error)
                : ''
          }
        />
        <FormSelect
          label="Kind"
          name="item-category"
          value={category}
          disabled={Boolean(editing)}
          onChange={(e) => setCategory(e.target.value as ProductCategory)}
        >
          {KINDS.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </FormSelect>
        {!keepsStock(category) && (
          <p className="text-[13px] text-subtle">
            Price list only: {category === 'lens' ? 'lenses are made for each order' : 'no stock'},
            so it does not show in Inventory.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Name" error={fields.name} {...field('name')} />
          <FormField
            label="SKU (e.g. FR-RB-2140)"
            error={skuTaken ? errorMessage(add.error) : fields.sku}
            {...field('sku')}
          />
          <FormField label="Brand (optional)" error={fields.brand} {...field('brand')} />
          <FormField
            label="Selling price (₱)"
            inputMode="decimal"
            error={fields.price}
            {...field('price')}
          />
          {showCost && (
            <FormField
              label="Cost (₱, optional)"
              inputMode="decimal"
              error={fields.cost}
              {...field('cost')}
            />
          )}
          {stocked && (
            <FormField
              label="Starting stock (optional)"
              inputMode="numeric"
              error={fields.quantity}
              {...field('stock')}
            />
          )}
        </div>
        {framed && (
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm text-subtle">Frame details (optional)</legend>
            {FRAME_FIELDS.map(([key, label]) => (
              <FormField key={key} label={label} error={fields[key]} {...field(key)} />
            ))}
          </fieldset>
        )}
        <ModalFooter>
          {editing && (
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => setConfirming(true)}
              className={outlineButton}
            >
              Remove item
            </button>
          )}
          <button type="submit" disabled={!ready || add.isPending} className={primaryButton}>
            {add.isPending ? 'Saving…' : editing ? 'Save' : 'Add item'}
          </button>
        </ModalFooter>
      </form>
      {editing && confirming && (
        <ConfirmDialog
          title="Remove this item?"
          description={`${editing.name} comes off sale.`}
          confirmLabel="Remove"
          onConfirm={() => {
            setConfirming(false);
            remove.mutate(editing, { onSuccess: onClose });
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </Modal>
  );
}
