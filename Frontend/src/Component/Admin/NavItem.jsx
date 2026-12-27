import React from 'react';
import { MoreVertical } from 'lucide-react';

const NavItem = ({
  id,
  name,
  label,
  icon: Icon,
  currentTab,
  onClick,
  toggleSidebar,
  isSidebarCollapsed,
  onCustomizeClick,
  isMoreMenuOpen = false,
}) => {
  const displayLabel = label || name;
  const isActive = currentTab === name;

  const handleClick = () => {
    onClick(name);
    if (toggleSidebar && window.innerWidth < 1024) {
      toggleSidebar();
    }
  };

  return (
    <div className="relative group/navitem flex items-center">
      <button
        id={id}
        type="button"
        onClick={handleClick}
        title={isSidebarCollapsed ? displayLabel : undefined}
        className={`flex items-center w-full rounded-xl transition-all duration-200 cursor-pointer ${
          isActive
            ? 'bg-white/15 text-white font-semibold shadow-sm'
            : 'text-white/85 hover:bg-white/10 hover:text-white font-medium'
        } ${
          isSidebarCollapsed
            ? 'md:justify-center md:px-0 md:py-2.5 px-3 py-2.5 gap-3 md:gap-0 pr-9 md:pr-0'
            : onCustomizeClick
            ? 'pl-3 pr-8 py-2.5 gap-3'
            : 'px-3 py-2.5 gap-3'
        }`}
      >
        <Icon className="w-5 h-5 shrink-0 text-white" />
        {isSidebarCollapsed ? (
          <span className="md:hidden text-sm text-left whitespace-nowrap truncate">{displayLabel}</span>
        ) : (
          <span className="text-sm text-left whitespace-nowrap truncate">{displayLabel}</span>
        )}
      </button>

      {onCustomizeClick && (
        <button
          type="button"
          data-more-menu-trigger="true"
          onClick={(e) => {
            e.stopPropagation();
            onCustomizeClick(e, name);
          }}
          title="Menu options"
          aria-label={`Menu options for ${name}`}
          className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/75 hover:text-white hover:bg-white/15 transition-opacity cursor-pointer ${
            isSidebarCollapsed
              ? 'md:hidden opacity-80'
              : isMoreMenuOpen
              ? 'opacity-100 bg-white/15 text-white'
              : 'opacity-100 md:opacity-0 md:group-hover/navitem:opacity-100 md:focus:opacity-100'
          }`}
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export default NavItem;
