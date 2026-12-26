export const categories = [
  "Sofa", "Chair", "Dining Table", "Bed", "Wardrobe", "TV Unit", "Kitchen Cabinet",
  "Office Furniture", "Other",
] as const;

export type Category = (typeof categories)[number];

type Demo = {
  id: string;
  room: string;
  product: string;
  category: Category;
  placement: string;
};

export const demos: readonly Demo[] = [
  { id: "living-room", room: "Living Room", product: "Teal three-seater sofa", category: "Sofa", placement: "Centre the sofa against the plain wall." },
  { id: "room-corner", room: "Balcony Corner", product: "Woven teak chair", category: "Chair", placement: "Angle the chair slightly towards the balcony." },
  { id: "dining-room", room: "Dining Nook", product: "Four-seater dining set", category: "Dining Table", placement: "Centre the table with space around the chairs." },
  { id: "bedroom", room: "Bedroom", product: "Walnut queen bed", category: "Bed", placement: "Set the headboard against the wall beside the window." },
  { id: "kitchen", room: "Kitchen", product: "Sage and oak cabinets", category: "Kitchen Cabinet", placement: "Fit the base units under the existing granite counter." },
  { id: "tv-unit", room: "TV Wall", product: "Slatted teak TV unit", category: "TV Unit", placement: "Centre the console beneath the wall-mounted TV." },
];

export function demoImage(id: string, side: "before" | "product" | "after") {
  return `/demo/${id}-${side}.webp`;
}
