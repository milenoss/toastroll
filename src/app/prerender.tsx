// Build-time only (scripts/prerender.mjs): static HTML of the public pages for crawlers that don't run JS.
import { renderToString } from 'react-dom/server';
import { Page as Home } from '../home/Page';
import { HOME_FAQ as FAQ } from './faq';
import { PAGES, NotFound, DEFAULT_TITLE, SITE, MOVED, llmsBlog } from './pages';

export { PAGES, FAQ, DEFAULT_TITLE, SITE, MOVED, llmsBlog };
export const render = (path: string) => renderToString(path === '/' ? <Home /> : path === '/404' ? <NotFound /> : <>{PAGES[path].render()}</>);
