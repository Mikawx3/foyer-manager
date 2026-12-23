import type { Category, CategoryColorKey } from "@foyer/types";
import {
  Car,
  Droplet,
  Ellipsis,
  HeartPulse,
  House,
  ShieldCheck,
  ShoppingBasket,
  Tag,
  Tv,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { getCategoryColorKey } from "../../lib/category-colors.ts";

/** Pale background and dark ink of the same hue: each pair keeps at least 4.5:1. */
const TONES: Record<CategoryColorKey, { tint: string; ink: string }> = {
  groceries: { tint: "#e1ebfd", ink: "#1d4fb8" },
  rent: { tint: "#fde2e6", ink: "#b01c3a" },
  utilities: { tint: "#fdeed2", ink: "#855003" },
  water: { tint: "#d8f1f6", ink: "#0b6073" },
  internet: { tint: "#ebe5fd", ink: "#5b32c4" },
  streaming: { tint: "#fce3ef", ink: "#a81f63" },
  insurance: { tint: "#e4e5fc", ink: "#4338ca" },
  transport: { tint: "#d8f3ef", ink: "#0f655c" },
  health: { tint: "#dcf3e3", ink: "#176b36" },
  teal: { tint: "#d9f0ee", ink: "#0b5f58" },
  pink: { tint: "#fae3fd", ink: "#8f1fa3" },
  other: { tint: "#e9e8e6", ink: "#4b5563" },
};

const ICON_BY_SLUG: Record<string, LucideIcon> = {
  groceries: ShoppingBasket,
  rent: House,
  utilities: Zap,
  water: Droplet,
  internet: Wifi,
  streaming: Tv,
  insurance: ShieldCheck,
  transport: Car,
  health: HeartPulse,
  other: Ellipsis,
};

type IconCategory = Pick<Category, "name" | "slug" | "color">;

function toneOf(category: IconCategory | undefined) {
  return category
    ? TONES[getCategoryColorKey(category.name, category.slug, category.color)]
    : TONES.other;
}

function iconOf(category: IconCategory | undefined): LucideIcon {
  return (category?.slug && ICON_BY_SLUG[category.slug]) || Tag;
}

interface CategoryIconProps {
  category: IconCategory | undefined;
  size?: "md" | "lg";
  /** In the add form the chosen category is dark, the others neutral. */
  choice?: "on" | "off";
}

export function CategoryIcon({ category, size = "md", choice }: CategoryIconProps) {
  const Icon = iconOf(category);
  const tone = toneOf(category);
  const style =
    choice === "on"
      ? { backgroundColor: "#1c1917", color: "#ffffff" }
      : { backgroundColor: tone.tint, color: tone.ink };

  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full ${
        size === "lg" ? "h-12 w-12" : "h-10 w-10"
      }`}
      style={style}
    >
      <Icon className={size === "lg" ? "h-[22px] w-[22px]" : "h-5 w-5"} strokeWidth={2} />
    </span>
  );
}
