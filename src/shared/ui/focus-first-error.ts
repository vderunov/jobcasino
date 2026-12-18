import { type RefObject, useEffect } from "react";

/**
 * After a rejected submit, moves focus to what needs fixing: the first invalid field, the first
 * option of a group with an error, or else the form-level error (which carries tabIndex={-1}).
 * Without it focus stays on the disabled submit button and drops to the page, so keyboard users
 * lose their place.
 */
export function useFocusFirstError(
  form: RefObject<HTMLFormElement | null>,
  errors: object | undefined,
) {
  useEffect(() => {
    if (!errors) return;
    const target = form.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"], fieldset[aria-describedby], p[role="alert"]',
    );
    (target instanceof HTMLFieldSetElement
      ? target.querySelector<HTMLElement>("input")
      : target
    )?.focus();
  }, [errors, form]);
}
