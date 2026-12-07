import { avatarGradient, initials } from '../lib/format';

interface AvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: number;
  online?: boolean;
  ring?: 'none' | 'new' | 'viewed';
  className?: string;
}

export function Avatar({
  name,
  photoUrl,
  size = 48,
  online,
  ring = 'none',
  className = '',
}: AvatarProps) {
  const avatar = (
    <span
      className="gist-avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.34),
        background: avatarGradient(name),
      }}
    >
      {photoUrl ? <img src={photoUrl} alt={name} loading="lazy" /> : initials(name)}
    </span>
  );

  return (
    <span className={`avatar-wrap ${className}`} style={{ width: size, height: size }}>
      {ring === 'none' ? (
        avatar
      ) : (
        <span className={`status-ring ${ring === 'viewed' ? 'viewed' : ''}`}>{avatar}</span>
      )}
      {online !== undefined && <span className={`gist-presence ${online ? 'online' : ''}`} />}
    </span>
  );
}
