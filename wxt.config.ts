import { defineConfig } from 'wxt';

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: '__MSG_extName__',
    short_name: 'LudaxProxy Switcher',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    homepage_url: 'https://github.com/LudaxProxy/ludax-proxy-switcher',
    minimum_chrome_version: '116',
    permissions: [
      'proxy',
      'offscreen',
      'browsingData',
      'scripting',
      'declarativeNetRequestWithHostAccess',
      'storage',
      'webRequest',
      'webRequestAuthProvider',
      'privacy',
      'alarms',
      'notifications',
      'activeTab',
    ],
    host_permissions: ['<all_urls>'],
    action: { default_title: '__MSG_extName__' },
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
  },
});
