import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  Heart,
  Home,
  ListMusic,
  LogIn,
  LogOut,
} from "lucide-react";
import {
  UserProfileSidebar,
  type NavItem,
  type UserProfile,
} from "./ui/menu";
import { getAvatarImageFallbackUrl, getAvatarImageUrl } from "../utils/avatarUrl.ts";

export interface AuthenticatedUserSummary {
  name: string;
  displayName?: string;
  email: string;
  avatarUrl?: string | null;
}

export interface UserProfileMenuProps {
  user: AuthenticatedUserSummary | null;
  onOpenAuth: () => void;
  onNavigateHome: () => void;
  onNavigateLiked: () => void;
  onNavigatePlaylists: () => void;
  onLogout: () => void;
}

export function UserProfileMenu({
  user,
  onOpenAuth,
  onNavigateHome,
  onNavigateLiked,
  onNavigatePlaylists,
  onLogout,
}: UserProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  if (!user) {
    return (
      <button
        type="button"
        onClick={onOpenAuth}
        className="flex items-center gap-2 rounded-full border border-line bg-surface/80 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-all hover:scale-[1.02] hover:bg-gunmetal"
      >
        <LogIn className="size-3.5" />
        <span>Entrar</span>
      </button>
    );
  }

  const resolvedName = user.displayName?.trim() || user.name;
  const initials = resolvedName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const requestedAvatarUrl = getAvatarImageUrl(user.avatarUrl);
  const fallbackAvatarUrl = getAvatarImageFallbackUrl(user.avatarUrl, requestedAvatarUrl);
  const avatarUrl = failedAvatarUrl === requestedAvatarUrl ? fallbackAvatarUrl : requestedAvatarUrl;

  const profile: UserProfile = {
    name: resolvedName,
    email: user.email,
    avatarUrl: user.avatarUrl ?? undefined,
    initials,
  };

  const navItems: NavItem[] = [
    {
      icon: <Home className="size-4" />,
      label: "Início",
      onClick: () => {
        setOpen(false);
        onNavigateHome();
      },
    },
    {
      icon: <Heart className="size-4" />,
      label: "Músicas Curtidas",
      onClick: () => {
        setOpen(false);
        onNavigateLiked();
      },
    },
    {
      icon: <ListMusic className="size-4" />,
      label: "Minhas Playlists",
      onClick: () => {
        setOpen(false);
        onNavigatePlaylists();
      },
    },
  ];

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="true"
        className="group flex items-center gap-2.5 rounded-full border border-line bg-surface/80 px-2.5 py-1.5 text-left text-xs text-white backdrop-blur-md transition-all hover:bg-gunmetal"
      >
        {avatarUrl && failedAvatarUrl !== avatarUrl ? (
          <img
            key={avatarUrl}
            src={avatarUrl}
            alt={profile.name}
            onError={() => setFailedAvatarUrl(avatarUrl)}
            className="size-7 rounded-full border border-line object-cover"
          />
        ) : (
          <span className="flex size-7 items-center justify-center rounded-full bg-white text-2xs font-bold text-black">
            {initials || "U"}
          </span>
        )}

        <span className="max-w-32.5 truncate font-medium text-white">
          {profile.name}
        </span>

        <ChevronDown
          className={`size-3.5 text-pale-slate transition-transform duration-200 ${
            open ? "rotate-180 text-white" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 z-50 mt-2 origin-top-right"
          >
            <UserProfileSidebar
              user={profile}
              navItems={navItems}
              logoutItem={{
                icon: <LogOut className="size-4" />,
                label: "Sair da conta",
                onClick: () => {
                  setOpen(false);
                  onLogout();
                },
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
