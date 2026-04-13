'use client'

interface Props {
  src: string
  title: string
}

/**
 * Iframe embed for launching full app pages inside a WidgetWindow.
 * Sandbox allows navigation within the same origin only.
 */
export function EmbeddedPage({ src, title }: Props) {
  return (
    <div className="w-full h-full flex flex-col bg-bg-base overflow-hidden">
      <iframe
        src={src}
        title={title}
        className="flex-1 w-full border-none"
        style={{ colorScheme: 'dark', minHeight: 0 }}
        sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-top-navigation-by-user-activation"
      />
    </div>
  )
}
