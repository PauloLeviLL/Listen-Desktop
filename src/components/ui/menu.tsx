import * as React from "react";
import { motion, type Variants } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { getAvatarImageFallbackUrl, getAvatarImageUrl } from "../../utils/avatarUrl.ts";

export interface NavItem {
  icon: React.ReactNode;
  label: string;
  href?: string;
  onClick?: () => void;
  isSeparator?: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  avatarUrl?: string;
  initials?: string;
}

export interface UserProfileSidebarProps {
  user: UserProfile;
  navItems: NavItem[];
  logoutItem: {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
  };
  className?: string;
}

const sidebarVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.06,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, x: -12 },
  visible: {
    opacity: 1,
    x: 0,
    transition: {
      type: "spring" as const,
      stiffness: 150,
      damping: 18,
    },
  },
};

export const UserProfileSidebar = React.forwardRef<
  HTMLDivElement,
  UserProfileSidebarProps
>(({ user, navItems, logoutItem, className }, ref) => {
  const fallbackInitials = (user.initials || user.name || "U")
    .trim()
    .slice(0, 2)
    .toUpperCase();
  const requestedAvatarUrl = getAvatarImageUrl(user.avatarUrl);
  const fallbackAvatarUrl = getAvatarImageFallbackUrl(user.avatarUrl, requestedAvatarUrl);
  const [failedImageUrl, setFailedImageUrl] = React.useState<string | null>(null);
  const avatarUrl = failedImageUrl === requestedAvatarUrl ? fallbackAvatarUrl : requestedAvatarUrl;

  return (
    <motion.aside
      ref={ref}
      className={[
        "flex w-72 flex-col rounded-xl border border-line bg-surface/95 p-3.5 text-white shadow-2xl backdrop-blur-xl",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
      initial="hidden"
      animate="visible"
      variants={sidebarVariants}
      aria-label="Menu do perfil"
    >
      <motion.div
        variants={itemVariants}
        className="flex items-center gap-3 px-1.5 py-1"
      >
        {avatarUrl && failedImageUrl !== avatarUrl ? (
          <img
            key={avatarUrl}
            src={avatarUrl}
            alt={user.name}
            onError={() => setFailedImageUrl(avatarUrl)}
            className="size-10 shrink-0 rounded-full border border-line object-cover"
          />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-black">
            {fallbackInitials}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-white">
            {user.name}
          </span>
          <span className="truncate text-xs text-pale-slate">{user.email}</span>
        </div>
      </motion.div>

      <motion.div variants={itemVariants} className="my-2.5 border-t border-line" />

      <nav className="space-y-0.5" role="navigation">
        {navItems.map((item, index) => {
          const content = (
            <>
              <span className="mr-2.5 flex size-4 shrink-0 items-center justify-center text-pale-slate transition-colors group-hover:text-white">
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
              <ChevronRight className="ml-auto size-3.5 text-pale-slate opacity-0 transition-opacity group-hover:opacity-100" />
            </>
          );

          const itemClass =
            "group flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-pale-slate transition-colors hover:bg-gunmetal hover:text-white";

          return (
            <React.Fragment key={`${item.label}-${index}`}>
              {item.isSeparator && (
                <motion.div
                  variants={itemVariants}
                  className="my-1.5 border-t border-line"
                />
              )}
              {item.onClick ? (
                <motion.button
                  type="button"
                  variants={itemVariants}
                  onClick={item.onClick}
                  className={itemClass}
                >
                  {content}
                </motion.button>
              ) : (
                <motion.a
                  href={item.href ?? "#"}
                  variants={itemVariants}
                  className={itemClass}
                >
                  {content}
                </motion.a>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      <motion.div
        variants={itemVariants}
        className="mt-2.5 border-t border-line pt-2"
      >
        <button
          type="button"
          onClick={logoutItem.onClick}
          className="group flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
        >
          <span className="mr-2.5 flex size-4 shrink-0 items-center justify-center text-pale-slate transition-colors group-hover:text-white">
            {logoutItem.icon}
          </span>
          <span>{logoutItem.label}</span>
        </button>
      </motion.div>
    </motion.aside>
  );
});

UserProfileSidebar.displayName = "UserProfileSidebar";
