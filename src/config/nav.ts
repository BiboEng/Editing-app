// The sidebar. To add a feature: add a line here and a page at its href. Set `soon` until it is ready.
import {
  AudioLines,
  Clapperboard,
  FolderOpen,
  Image,
  type LucideIcon,
  Send,
  Settings,
  UserRound,
  WalletCards,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  soon?: boolean;
}

export const mainNav: NavItem[] = [
  { id: "edit", label: "Video editing", icon: Clapperboard, href: "/" },
  { id: "projects", label: "Past projects", icon: FolderOpen, href: "/projects" },
  { id: "thumbnails", label: "Thumbnails", icon: Image, soon: true },
  { id: "voice", label: "Voiceovers", icon: AudioLines, soon: true },
  { id: "post", label: "Posting", icon: Send, soon: true },
];
export const footNav: NavItem[] = [
  { id: "account", label: "Account", icon: UserRound, href: "/account" },
  { id: "settings", label: "Settings", icon: Settings, href: "/settings" },
  { id: "credits", label: "Credits", icon: WalletCards, href: "/credits" },
];
