import { defineConfig } from 'wxt';

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // MV3 for Firefox too (WXT would build MV2 for it by default).
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: '__MSG_extName__',
    short_name: 'LudaxProxy Switcher',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    homepage_url: 'https://ludaxproxy.com/chrome-extension',
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'switcher@ludaxproxy.com',
              // 128: scripting.registerContentScripts with world MAIN (time zone / language).
              strict_min_version: '128.0',
              // Nothing is collected: the only calls are the connection checks the user sees.
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : { minimum_chrome_version: '116' }),
    permissions: [
      'proxy',
      'browsingData',
      'scripting',
      'declarativeNetRequestWithHostAccess',
      'storage',
      'webRequest',
      'privacy',
      'alarms',
      'notifications',
      'activeTab',
      // Proxy logins: Chrome answers them with webRequestAuthProvider, Firefox with blocking
      // webRequest. Firefox has no offscreen documents (lib/fresh-check.ts).
      ...(browser === 'firefox' ? ['webRequestBlocking'] : ['offscreen', 'webRequestAuthProvider']),
    ],
    host_permissions: ['<all_urls>'],
    action: { default_title: '__MSG_appName__' },
    commands: {
      'toggle-proxy': {
        suggested_key: { default: 'Alt+Shift+P' },
        description: '__MSG_cmdToggle__',
      },
      'next-profile': {
        suggested_key: { default: 'Alt+Shift+N' },
        description: '__MSG_cmdNext__',
      },
    },
    icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
  }),
});
