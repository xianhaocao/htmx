import React, { useEffect, useRef, useState, useMemo } from 'react';

// Define TypeScript types for HTMX attributes
interface HtmxAttributes {
  // Core attributes
  hxGet?: string;
  hxPost?: string;
  hxPut?: string;
  hxDelete?: string;
  hxPatch?: string;
  hxTrigger?: string;
  hxTarget?: string;
  hxSwap?: string;
  hxSelect?: string;
  hxInclude?: string;
  hxExclude?: string;
  hxParams?: string;
  hxVals?: string;
  hxHeaders?: string;
  hxConfirm?: string;
  hxPrompt?: string;
  hxIndicator?: string;
  hxDisable?: string;
  hxDisinherit?: string;
  hxInherit?: string;
  hxPreserve?: string;
  hxPushUrl?: string | boolean;
  hxReplaceUrl?: string | boolean;
  hxHistory?: string | boolean;
  hxHistoryElt?: string;
  hxBoost?: string | boolean;
  hxSync?: string;
  hxOob?: string;
  hxRequest?: string;
  hxExt?: string;
  
  // Extension attributes
  wsConnect?: string;
  wsSend?: string;
  sseConnect?: string;
  sseSwap?: string;
  realtimeConnect?: string;
  realtimeProtocols?: string;
}

// React HtmxComponent props
interface HtmxComponentProps extends HtmxAttributes, React.HTMLAttributes<HTMLElement> {
  component?: keyof React.ReactHTML;
  children?: React.ReactNode;
}

/**
 * React wrapper component for HTMX
 * 
 * This component allows you to use HTMX attributes as React props while
 * properly handling React lifecycle events and state synchronization.
 * 
 * @example
 * // Basic usage
 * <HtmxComponent hxGet="/api/data" hxSwap="outerHTML">
 *   Click me to load data
 * </HtmxComponent>
 * 
 * @example
 * // With custom component
 * <HtmxComponent component="form" hxPost="/api/submit" hxTarget="#result">
 *   <input type="text" name="message" />
 *   <button type="submit">Submit</button>
 * </HtmxComponent>
 */
const HtmxComponent: React.FC<HtmxComponentProps> = ({
  component = 'div',
  children,
  ...props
}) => {
  // Separate HTMX attributes from React props
  const { htmxProps, reactProps } = useMemo(() => {
    const htmxProps: Record<string, any> = {};
    const reactProps: Record<string, any> = {};
    
    for (const [key, value] of Object.entries(props)) {
      // Check if it's an HTMX attribute
      if (key.startsWith('hx') || key.startsWith('ws') || key.startsWith('sse') || key.startsWith('realtime')) {
        // Convert camelCase to kebab-case for HTMX attributes
        const kebabKey = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
        htmxProps[kebabKey] = value;
      } else {
        reactProps[key] = value;
      }
    }
    
    return { htmxProps, reactProps };
  }, [props]);
  
  // Ref to the DOM element
  const ref = useRef<HTMLElement>(null);
  
  // State to track if HTMX is loaded
  const [htmxLoaded, setHtmxLoaded] = useState(false);
  
  // Effect to wait for HTMX to be loaded
  useEffect(() => {
    if (window.htmx) {
      setHtmxLoaded(true);
    } else {
      // Wait for HTMX to be loaded
      const checkHtmx = () => {
        if (window.htmx) {
          setHtmxLoaded(true);
        }
      };
      
      // Check immediately and then every 100ms
      checkHtmx();
      const interval = setInterval(checkHtmx, 100);
      
      // Cleanup
      return () => clearInterval(interval);
    }
  }, []);
  
  // Effect to update HTMX attributes when props change
  useEffect(() => {
    if (!htmxLoaded || !ref.current) return;
    
    const element = ref.current;
    
    // Update HTMX attributes
    for (const [key, value] of Object.entries(htmxProps)) {
      if (value === undefined || value === null || value === false) {
        element.removeAttribute(key);
      } else {
        element.setAttribute(key, value === true ? '' : value.toString());
      }
    }
    
    // Process the element with HTMX
    window.htmx.process(element);
    
    // Cleanup: Remove all HTMX attributes when component unmounts
    return () => {
      if (element) {
        for (const key of Object.keys(htmxProps)) {
          element.removeAttribute(key);
        }
      }
    };
  }, [htmxLoaded, htmxProps]);
  
  // Create the component with the ref and props
  const Component = component;
  return (
    <Component ref={ref} {...reactProps}>
      {children}
    </Component>
  );
};

// Create shortcut components for common HTML elements
const Htmx = {
  Component: HtmxComponent,
  Div: (props: HtmxComponentProps) => <HtmxComponent component="div" {...props} />,
  Button: (props: HtmxComponentProps) => <HtmxComponent component="button" {...props} />,
  Form: (props: HtmxComponentProps) => <HtmxComponent component="form" {...props} />,
  A: (props: HtmxComponentProps) => <HtmxComponent component="a" {...props} />,
  Input: (props: HtmxComponentProps) => <HtmxComponent component="input" {...props} />,
  Select: (props: HtmxComponentProps) => <HtmxComponent component="select" {...props} />,
  Textarea: (props: HtmxComponentProps) => <HtmxComponent component="textarea" {...props} />,
  Span: (props: HtmxComponentProps) => <HtmxComponent component="span" {...props} />,
  Img: (props: HtmxComponentProps) => <HtmxComponent component="img" {...props} />,
};

// Custom hook for HTMX event handling
const useHtmxEvent = (
  eventName: string,
  handler: (event: CustomEvent) => void,
  elementRef?: React.RefObject<HTMLElement>
) => {
  useEffect(() => {
    const element = elementRef?.current || document;
    if (!element) return;
    
    const eventHandler = (event: Event) => {
      handler(event as CustomEvent);
    };
    
    element.addEventListener(eventName, eventHandler);
    
    return () => {
      element.removeEventListener(eventName, eventHandler);
    };
  }, [eventName, handler, elementRef]);
};

// Custom hook for HTMX AJAX requests
const useHtmx = () => {
  return {
    ajax: (opts: {
      method: string;
      url: string;
      target?: string;
      swap?: string;
      values?: Record<string, any>;
      headers?: Record<string, any>;
    }) => {
      if (!window.htmx) {
        throw new Error('HTMX is not loaded');
      }
      
      return window.htmx.ajax(opts.method, opts.url, {
        target: opts.target,
        swap: opts.swap,
        values: opts.values,
        headers: opts.headers
      });
    }
  };
};

// TypeScript type definitions
export type { HtmxAttributes, HtmxComponentProps };
export { HtmxComponent, Htmx, useHtmxEvent, useHtmx };

export default Htmx;
