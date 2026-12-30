import type { Metadata, Viewport } from 'next'
import './globals.css'
export const metadata: Metadata = {
  title: 'Agri360 MCP — Field workspace',
  description: 'Inspect parcels, compare growing scenarios and review plans.',
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#112f25' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
