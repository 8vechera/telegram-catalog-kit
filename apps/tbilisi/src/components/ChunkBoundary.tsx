import { Component, type ReactNode } from 'react';

interface ChunkBoundaryProps {
  /** Что показать вместо ленивого чанка, если он не загрузился. */
  fallback: ReactNode;
  onError?: () => void;
  children: ReactNode;
}

/**
 * Граница для ленивых чанков (карта): чанк не загрузился (нет сети, старая выкладка) — вместо падения всей страницы
 * показываем fallback. Ошибки внутри самой карты (нет WebGL) ловит она сама — onError.
 */
export class ChunkBoundary extends Component<ChunkBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    this.props.onError?.();
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
