"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CloudUpload, Compass, Flame, Library } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/releases", label: "Releases", icon: Flame },
  { href: "/cloud", label: "My Cloud", icon: CloudUpload },
  { href: "/library", label: "Library", icon: Library },
];

export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-panel border-t border-white/10"
      style={{
        height: "calc(var(--bottom-nav-h) + var(--safe-bottom))",
        paddingBottom: "var(--safe-bottom)",
      }}
    >
      <div className="grid grid-cols-4 h-[var(--bottom-nav-h)]">
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                active ? "text-emerald-400" : "text-zinc-400"
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? "stroke-[2.4]" : ""}`} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
