// Svelte HTMX Bridge - A wrapper to use HTMX with Svelte

import { onMount, onDestroy, get_current_component } from 'svelte';

// Convert camelCase to kebab-case for HTMX attributes
function toKebabCase(str) {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

// Svelte component that wraps HTMX
const Htmx = {
  props: ['component', 'children', '...rest'],

  setup(props) {
    const component = get_current_component();
    const elementRef = null;

    // Function to update HTMX attributes
    const updateHtmxAttributes = () => {
      if (!elementRef) return;

      // Remove all existing hx- attributes
      Array.from(elementRef.attributes).forEach(attr => {
        if (attr.name.startsWith('hx-') || attr.name.startsWith('ws-') || attr.name.startsWith('sse-') || attr.name.startsWith('realtime-')) {
          elementRef.removeAttribute(attr.name);
        }
      });

      // Add new HTMX attributes
      Object.entries(props.rest).forEach(([key, value]) => {
        if (key.startsWith('hx') || key.startsWith('ws') || key.startsWith('sse') || key.startsWith('realtime')) {
          const kebabKey = toKebabCase(key);
          if (value !== undefined && value !== null) {
            if (typeof value === 'boolean') {
              elementRef.setAttribute(kebabKey, '');
            } else {
              elementRef.setAttribute(kebabKey, value);
            }
          }
        }
      });

      // Manually trigger htmx to process the element
      if (window.htmx) {
        window.htmx.process(elementRef);
      }
    };

    // On mount, initialize HTMX attributes
    onMount(() => {
      elementRef = component.$$.ref;
      updateHtmxAttributes();
    });

    // On update, refresh HTMX attributes
    component.$$.update = () => {
      updateHtmxAttributes();
    };

    // On destroy, cleanup HTMX event listeners
    onDestroy(() => {
      if (elementRef && window.htmx) {
        window.htmx.process(elementRef, true);
      }
    });

    return {
      elementRef
    };
  },

  render({ component = 'div', children, ...rest }) {
    return `
      <${component} ref="elementRef">
        ${children}
      </${component}>
    `;
  }
};

// Helper function to create HTMX event listeners
export function useHtmxEvent(eventName, handler) {
  onMount(() => {
    document.addEventListener(eventName, handler);
  });

  onDestroy(() => {
    document.removeEventListener(eventName, handler);
  });
}

// Helper function to access htmx instance
export function useHtmx() {
  return window.htmx;
}

// Shortcut components for common elements
export const Div = (props) => Htmx({ component: 'div', ...props });
export const Button = (props) => Htmx({ component: 'button', ...props });
export const Form = (props) => Htmx({ component: 'form', ...props });
export const Input = (props) => Htmx({ component: 'input', ...props });
export const Select = (props) => Htmx({ component: 'select', ...props });
export const Textarea = (props) => Htmx({ component: 'textarea', ...props });

export default Htmx;