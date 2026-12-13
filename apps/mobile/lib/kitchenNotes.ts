// The suggestions under the kitchen notes, by what the item is -- not "Cut
// in half" on fries or a dessert. The same as the website's
// apps/web/lib/ordering/kitchen-notes.ts (keep the two in step).
//
// One the item already offers as a choice (the Caesar's "Dressing On Side")
// is left out. Drinks and sauces have no notes at all.

const SANDWICH = ['Cut in half', 'Sauce on the side', 'Light sauce', 'Extra crispy / well pressed', 'Wrap separately'];
const WRAP = ['Cut in half', 'Sauce on the side', 'Light sauce', 'Extra toasted'];
const FRIES = ['Extra crispy', 'Light salt', 'No salt'];
const GRAVY_FRIES = ['Gravy on the side', 'Extra crispy'];
const LOADED_FRIES = ['Toppings on the side', 'Sauce on the side', 'Extra crispy'];
const SALAD = ['Dressing on the side', 'Light dressing', 'Pack separately'];
const OTHER_SIDE = ['Pack separately'];
const DESSERT = ['Extra spoon', 'Pack separately'];
const CATERING = ['Cut sandwiches in half', 'Dressings on the side', 'Label each platter'];

const lower = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

// Whether the item takes kitchen notes at all.
export function takesKitchenNotes(categoryName: string | null | undefined): boolean {
  return !['drinks', 'sauces'].includes(lower(categoryName));
}

function suggestionsFor(
  item: { name: string; is_catering?: boolean | null },
  categoryName: string | null | undefined,
  optionNames: string[]
): string[] {
  const name = lower(item.name);
  const category = lower(categoryName);
  if (item.is_catering) return CATERING;
  if (!takesKitchenNotes(categoryName)) return [];
  if (category.includes('wrap') || /\bwrap\b/.test(name)) return WRAP;
  if (category === 'combo' || /\bcombo\b/.test(name)) {
    // What's in it: a Caesar's dressing, loaded fries' toppings.
    const sides = optionNames.map(lower);
    return [
      'Extra crispy fries',
      ...(sides.some((o) => /caesar|greek salad|garden salad/.test(o)) ? ['Dressing on the side'] : []),
      ...(sides.some((o) => /greek fries|philly fries|loaded/.test(o)) ? ['Toppings on the side'] : []),
    ];
  }
  if (category === 'desserts' || /dessert|cheesecake|tiramisu|cookie|cannoli/.test(name)) return DESSERT;
  if (category === 'sides' || /fries|salad/.test(name)) {
    if (/salad/.test(name)) return SALAD;
    if (/gravy/.test(name)) return GRAVY_FRIES;
    if (name === 'fries' || name === 'french fries') return FRIES;
    if (/fries/.test(name)) return LOADED_FRIES;
    return OTHER_SIDE;
  }
  return SANDWICH;
}

// "Dressing on the side" and "Dressing On Side" are the same thing.
const plain = (s: string) => lower(s).replace(/\bthe\b/g, '').replace(/[^a-z]/g, '');

// The suggestions for this item, leaving out any it offers as a choice.
export function kitchenNoteSuggestions(
  item: { name: string; is_catering?: boolean | null },
  categoryName: string | null | undefined,
  optionNames: string[] = []
): string[] {
  const offered = optionNames.map(plain);
  return suggestionsFor(item, categoryName, optionNames).filter((s) => !offered.includes(plain(s)));
}
