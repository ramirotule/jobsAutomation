"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BriefcaseBusiness,
  LayoutDashboard,
  MessageSquareText,
  Send,
  UserRound,
  type LucideIcon,
} from "lucide-react";

interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_LINKS: NavLink[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/vacantes", label: "Vacantes", icon: BriefcaseBusiness },
  { href: "/buscar-empleo", label: "Posts de LinkedIn", icon: MessageSquareText },
  { href: "/postulaciones", label: "Postulaciones", icon: Send },
  { href: "/configuracion", label: "Alertas", icon: Bell },
  { href: "/perfil", label: "Perfil", icon: UserRound },
];

export function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SidebarLinks() {
  const pathname = usePathname();

  return (
    <nav className="flex-1 px-3 py-4 space-y-0.5">
      {NAV_LINKS.map(({ href, label, icon: Icon }) => {
        const active = isActivePath(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              active
                ? "bg-white dark:bg-gray-800 text-primary-700 dark:text-primary-300 shadow-sm ring-1 ring-gray-200 dark:ring-gray-700"
                : "text-gray-600 dark:text-gray-400 hover:bg-white/70 dark:hover:bg-gray-800/60 hover:text-gray-900 dark:hover:text-gray-100"
            }`}
          >
            <Icon className="size-4 shrink-0" strokeWidth={active ? 2.25 : 1.75} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
