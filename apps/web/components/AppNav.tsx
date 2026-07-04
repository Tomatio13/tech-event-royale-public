import Link from "next/link";

/**
 * グローバルナビ。
 * Discovery / Chat / Ops / Evolution の主要画面へ遷移する。
 */
const links = [
  { href: "/chat", label: "Chat", icon: "💬", key: "chat" },
  { href: "/discovery", label: "Discovery", icon: "⌕", key: "discovery" },
  { href: "/ops", label: "Ops", icon: "🔧", key: "ops" },
  { href: "/evolution", label: "Evolution", icon: "🧬", key: "evolution" },
] as const;

type AppNavProps = {
  active: "chat" | "discovery" | "ops" | "evolution";
  placement?: "default" | "chat";
};

export function AppNav({
  active,
  placement = "default",
}: AppNavProps) {
  const positionClass =
    placement === "chat"
      ? "left-4 md:left-[320px] xl:left-[344px]"
      : "left-4";

  return (
    <div className={`fixed top-4 z-50 ${positionClass}`}>
      <nav className="flex items-center gap-2 rounded-full border border-black/10 bg-white/90 p-2 shadow-sm backdrop-blur">
        {links.map((link) => {
          const isActive = active === link.key;

          return (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                isActive
                  ? "bg-[#c00014] text-white"
                  : "text-black/70 hover:bg-black/5"
              }`}
            >
              <span className="mr-2">{link.icon}</span>
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
