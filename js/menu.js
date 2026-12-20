// The Menu button's popup, which holds the commands that open dialogs.
//
// The browser does most of the work: the button opens and closes the popover
// through `command="toggle-popover"`, Escape and a tap outside close it, and
// closing returns focus to the button. This module adds what the browser
// doesn't: `aria-expanded`, arrow keys, and focus on the first item when the
// keyboard opens the menu.

export function setUpMenu(button, menu) {
  const group = menu.querySelector('[focusgroup]');
  // Items the stylesheet hides, such as those for a wide toolbar, are left
  // out of arrow-key movement.
  const items = () => [...group.querySelectorAll('button:not(:disabled)')].filter((b) => b.checkVisibility());
  // Set when the keyboard opens the menu. A tap or click leaves focus on the
  // button, as a native menu does.
  let enterOnOpen = false;

  button.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      enterOnOpen = true; // the button's own click opens the menu
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (menu.matches(':popover-open')) {
        items()[0]?.focus();
      } else {
        enterOnOpen = true;
        button.click();
      }
    }
  });

  // Focus moves here, not in a `command` listener: `command` fires before
  // the popover opens.
  menu.addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    button.setAttribute('aria-expanded', String(open));
    if (open && enterOnOpen) items()[0]?.focus();
    enterOnOpen = false;
  });

  // Close the menu when an item is chosen. This runs before the item's command
  // opens its dialog, so the dialog returns focus to the Menu button when it
  // closes.
  group.addEventListener('click', (e) => {
    if (e.target.closest('button')) menu.hidePopover();
  });

  // `focusgroup` gives arrow-key movement natively in Chromium. Elsewhere,
  // including Safari, add the roles and keys it would have given.
  if (!('focusGroup' in HTMLElement.prototype)) {
    group.setAttribute('role', 'menu');
    for (const item of group.querySelectorAll('button:not([role])')) item.setAttribute('role', 'menuitem');
    group.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const list = items();
      const current = list.indexOf(document.activeElement);
      if (current < 0) return;
      const last = list.length - 1;
      const next =
        e.key === 'Home' ? 0
        : e.key === 'End' ? last
        : (current + (e.key === 'ArrowUp' ? last : 1)) % list.length;
      e.preventDefault();
      list[next].focus({ preventScroll: true });
    });
  }
}
