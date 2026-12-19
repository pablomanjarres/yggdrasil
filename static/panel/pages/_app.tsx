import type { AppProps } from 'next/app';
import { IconContext } from '@phosphor-icons/react';
import Head from 'next/head';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-serif/latin-400.css';
import '../styles/base.css';
import '../styles/shell.css';
import '../styles/workspace.css';
import '../styles/panels.css';
import '../styles/narrow.css';
import '../styles/bench.css';
import '../styles/widgets.css';
import '../styles/project.css';
import '../styles/studio.css';
import '../styles/picture.css';
import '../styles/meters.css';
import '../styles/documents.css';
import '../styles/surface.css';
import icon from '../../../brand/app-icon.png';

export default function App({ Component, pageProps }: AppProps) {
  return <>
    <Head>
      <title>Yggdrasil · Workspace</title>
      <link rel="icon" href={icon.src} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
    </Head>
    <IconContext.Provider value={{ size: 18, className: 'glyph', weight: 'regular', 'aria-hidden': true }}>
      <Component {...pageProps} />
    </IconContext.Provider>
  </>;
}
