import { Modal } from "./modal";

/** A form shown in a window over the list while adding or editing; the close button returns to `closeHref`. */
export function Panel({ title, subtitle, closeHref, children }: { title: string; subtitle?: string; closeHref: string; children: React.ReactNode }) {
  return <Modal title={title} subtitle={subtitle} closeHref={closeHref}>{children}</Modal>;
}

export { AddLink } from "./add-link";
