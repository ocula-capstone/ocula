import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import type { NewProduct } from '@/api/products';
import { primaryButton } from '@/components/buttons';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { Modal, ModalFooter } from '@/components/Modal';
import { useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { keepsStock, useAddItem } from '@/features/inventory/useInventory';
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

// A new item for the price list: what it is, its SKU and selling price, the buying cost (admins and
// doctors only), the frame details for frames and shades, and how many are on the shelf here now.
// Lenses and services have no shelf stock (lenses are made for each order). Mount it only while
// open.
export function AddItemModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { current } = useBranch();
  const seesCost = user?.role === 'admin' || user?.role === 'optometrist';
  const [category, setCategory] = useState<ProductCategory>('frame');
  const [typed, setTyped] = useState<Typed>({
    sku: '',
    name: '',
    brand: '',
    price: '',
    cost: '',
    stock: '',
    frameModel: '',
    frameColor: '',
    frameSize: '',
    frameMaterial: '',
    frameShape: '',
  });
  const add = useAddItem();
  const fields = add.error instanceof ApiError ? (add.error.fields ?? {}) : {};
  const skuTaken = add.error instanceof ApiError && add.error.code === 'sku_taken';
  const framed = category === 'frame' || category === 'shades';
  const stocked = keepsStock(category);
  const field = (key: keyof Typed) => ({
    name: `item-${key}`,
    value: typed[key],
    onChange: (e: { target: { value: string } }) =>
      setTyped((t) => ({ ...t, [key]: e.target.value })),
  });
  const text = (v: string) => v.trim() || null;
  const ready =
    typed.sku.trim() !== '' &&
    typed.name.trim().length >= 2 &&
    /^\d+(\.\d{1,2})?$/.test(typed.price.trim()) &&
    (!stocked || typed.stock.trim() === '' || /^\d+$/.test(typed.stock.trim()));

  return (
    <Modal
      title="Add item"
      description={stocked && current ? `Starting stock goes to ${current.name}.` : undefined}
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
            cost: seesCost && typed.cost.trim() ? Number(typed.cost) : null,
            frameModel: framed ? text(typed.frameModel) : null,
            frameColor: framed ? text(typed.frameColor) : null,
            frameSize: framed ? text(typed.frameSize) : null,
            frameMaterial: framed ? text(typed.frameMaterial) : null,
            frameShape: framed ? text(typed.frameShape) : null,
          };
          add.mutate(
            { product, startingStock: stocked ? Number(typed.stock || 0) : 0 },
            { onSuccess: onClose },
          );
        }}
      >
        <FormError message={add.error && !skuTaken ? errorMessage(add.error) : ''} />
        <FormSelect
          label="Kind"
          name="item-category"
          value={category}
          onChange={(e) => setCategory(e.target.value as ProductCategory)}
        >
          {KINDS.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </FormSelect>
        {!stocked && (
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
          {seesCost && (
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
          <button type="submit" disabled={!ready || add.isPending} className={primaryButton}>
            {add.isPending ? 'Adding…' : 'Add item'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
