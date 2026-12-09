/** Логотипы мессенджеров (по макету: build.py → tg_logo / wa_logo). Остальные иконки — lucide-react. */
interface LogoProps {
  size?: number;
  className?: string;
}

export function TelegramLogo({ size = 20, className }: LogoProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M2.6 11.2 20.4 4.3c.9-.3 1.6.2 1.3 1.6l-3 14.2c-.2 1-.9 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-1 .5l.3-4.7 8.6-7.8c.4-.3-.1-.5-.6-.2L6.9 14 2.4 12.6c-1-.3-1-1 .2-1.4z" />
    </svg>
  );
}

export function WhatsAppLogo({ size = 20, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3z" />
      <path
        d="M9.2 7.8c-.3 0-.7.1-.9.5-.3.4-.8 1-.8 2.2 0 1.3.9 2.6 1.1 2.8.1.2 1.9 3 4.7 4 2.3.9 2.8.7 3.3.7.5-.1 1.6-.7 1.8-1.3.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.6-.4l-1.9-.9c-.3-.1-.5-.1-.7.2l-.8 1c-.2.2-.3.2-.6.1-.3-.2-1.2-.4-2.2-1.4-.8-.7-1.4-1.6-1.5-1.9-.2-.3 0-.4.1-.6l.5-.6c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.1c-.2-.5-.4-.5-.6-.5z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

/** Монограмма вместо аватара канала (демо без бренда риелтора): терракотовый круг с домиком. */
export function MonogramLogo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" className="shrink-0">
      <circle cx="13" cy="13" r="13" fill="#A25A3B" />
      <path
        d="M7.5 12.4 13 7.8l5.5 4.6v5.6a.9.9 0 0 1-.9.9h-3.1v-3.6h-3v3.6H8.4a.9.9 0 0 1-.9-.9z"
        fill="none"
        stroke="#fff"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
