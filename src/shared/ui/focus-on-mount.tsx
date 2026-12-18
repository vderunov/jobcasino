"use client";

import { useEffect } from "react";

/**
 * Moves focus to an element once it is on screen. For results of server-side form posts:
 * the redirect re-renders the page and the button that was pressed is gone, so focus
 * would drop to the top of the page. The target needs tabIndex={-1} if it is not a control.
 */
export function FocusOnMount({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.focus();
  }, [id]);
  return null;
}
