import {
  Banknote,
  Car,
  CirclePlus,
  CreditCard,
  Ellipsis,
  Gamepad2,
  Gift,
  HeartPulse,
  Home,
  Plane,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const categoryIcons: Record<string, LucideIcon> = {
  tag: Tag,
  home: Home,
  'shopping-cart': ShoppingCart,
  utensils: Utensils,
  car: Car,
  receipt: Receipt,
  'heart-pulse': HeartPulse,
  'gamepad-2': Gamepad2,
  'shopping-bag': ShoppingBag,
  'circle-ellipsis': Ellipsis,
  wallet: Wallet,
  'credit-card': CreditCard,
  'trending-up': TrendingUp,
  'plus-circle': CirclePlus,
  banknote: Banknote,
  gift: Gift,
  plane: Plane,
}

export function getCategoryIcon(icon: string | null | undefined): LucideIcon {
  return icon ? categoryIcons[icon] ?? Tag : Tag
}
