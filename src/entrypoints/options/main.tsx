import { createRoot } from 'react-dom/client';
import '../../ui/styles.css';
import './options.css';
import { Options } from './Options';

document.documentElement.lang = chrome.i18n.getUILanguage();
createRoot(document.getElementById('root')!).render(<Options />);
