import type { Directive, DirectiveBinding } from 'vue';

// Define TypeScript types for HTMX options
interface HtmxOptions {
  // Core attributes
  get?: string;
  post?: string;
  put?: string;
  delete?: string;
  patch?: string;
  trigger?: string;
  target?: string;
  swap?: string;
  select?: string;
  include?: string;
  exclude?: string;
  params?: string;
  vals?: string;
  headers?: string;
  confirm?: string;
  prompt?: string;
  indicator?: string;
  disable?: string;
  disinherit?: string;
  inherit?: string;
  preserve?: string;
  pushUrl?: string | boolean;
  replaceUrl?: string | boolean;
  history?: string | boolean;
  historyElt?: string;
  boost?: string | boolean;
  sync?: string;
  oob?: string;
  request?: string;
  ext?: string;
  
  // Extension attributes
  wsConnect?: string;
  wsSend?: string;
  sseConnect?: string;
  sseSwap?: string;
  realtimeConnect?: string;
  realtimeProtocols?: string;
}

// HTMX directive definition
const HtmxDirective: Directive = {
  /**
   * Called when the bound element is mounted into the DOM
   */
  mounted(el: HTMLElement, binding: DirectiveBinding<HtmxOptions>) {
    if (!window.htmx) {
      console.error('HTMX is not loaded. Please include HTMX before using this directive.');
      return;
    }

    // Set HTMX attributes from binding value
    setHtmxAttributes(el, binding.value);
    
    // Process the element with HTMX
    window.htmx.process(el);
  },

  /**
   * Called when the bound element's template updates (but possibly before its children update)
   */
  updated(el: HTMLElement, binding: DirectiveBinding<HtmxOptions>) {
    if (!window.htmx) return;

    // If the value has changed, update HTMX attributes
    if (binding.value !== binding.oldValue) {
      // Remove old attributes
      if (binding.oldValue) {
        removeHtmxAttributes(el, binding.oldValue);
      }
      
      // Set new attributes
      setHtmxAttributes(el, binding.value);
      
      // Re-process the element with HTMX
      window.htmx.process(el);
    }
  },

  /**
   * Called when the bound element is unmounted from the DOM
   */
  unmounted(el: HTMLElement, binding: DirectiveBinding<HtmxOptions>) {
    if (!window.htmx) return;

    // Remove all HTMX attributes
    removeHtmxAttributes(el, binding.value);
    
    // Cleanup HTMX event listeners
    window.htmx.off(el);
  }
};

/**
 * Sets HTMX attributes on an element
 * @param el The element to set attributes on
 * @param options The HTMX options to apply
 */
function setHtmxAttributes(el: HTMLElement, options: HtmxOptions = {}) {
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }

    // Convert camelCase key to kebab-case for HTMX attribute
    const attrKey = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    const attrValue = value === true ? '' : value.toString();

    // Prepend 'hx-' to core attributes
    const htmxKey = attrKey.startsWith('ws') || attrKey.startsWith('sse') || attrKey.startsWith('realtime') 
      ? attrKey 
      : `hx-${attrKey}`;

    el.setAttribute(htmxKey, attrValue);
  }
}

/**
 * Removes HTMX attributes from an element
 * @param el The element to remove attributes from
 * @param options The HTMX options to remove
 */
function removeHtmxAttributes(el: HTMLElement, options: HtmxOptions = {}) {
  for (const [key] of Object.entries(options)) {
    // Convert camelCase key to kebab-case for HTMX attribute
    const attrKey = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

    // Prepend 'hx-' to core attributes
    const htmxKey = attrKey.startsWith('ws') || attrKey.startsWith('sse') || attrKey.startsWith('realtime') 
      ? attrKey 
      : `hx-${attrKey}`;

    el.removeAttribute(htmxKey);
  }
}

/**
 * Vue plugin installation function
 */
const HtmxPlugin = {
  install(app: any) {
    // Register the custom directive
    app.directive('htmx', HtmxDirective);
    
    // Provide HTMX instance to components
    app.provide('htmx', window.htmx);
  }
};

// TypeScript type definitions
export type { HtmxOptions };
export { HtmxDirective, HtmxPlugin };

export default HtmxPlugin;
