import { useEffect } from 'react';

import { light } from './tokens';

const css = `:focus-visible:not(input):not(textarea){outline:3px solid ${light.color.focus}!important;outline-offset:2px}
:focus:not(:focus-visible),input:focus,textarea:focus{outline:none}
*{-webkit-tap-highlight-color:transparent}`;

export function useWebGlobalStyles(): void {
  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);
}
