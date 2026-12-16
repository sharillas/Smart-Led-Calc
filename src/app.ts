import { APP_VERSION } from './version';

const root = document.getElementById('app');
if (root) root.textContent = `Smart Led Calc ${APP_VERSION}`;
