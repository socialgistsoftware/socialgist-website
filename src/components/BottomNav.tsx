import { NavLink } from 'react-router-dom';
import { MessageCircle, Radio, User, LayoutGrid } from 'lucide-react';

const items = [
  { to: '/', label: 'Chats', icon: MessageCircle, end: true },
  { to: '/status', label: 'Status', icon: Radio },
  { to: '/channels', label: 'Channels', icon: LayoutGrid },
  { to: '/profile', label: 'Profile', icon: User },
];

export function BottomNav({ unread = 0 }: { unread?: number }) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <Icon size={21} strokeWidth={2.2} />
            <span>{item.label}</span>
            {item.to === '/' && unread > 0 && (
              <span className="nav-badge">{unread > 99 ? '99+' : unread}</span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}
