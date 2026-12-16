// The app talks to its data only through this object. The normal build sends
// requests to the Kairos API; the demo build (vite --mode demo) swaps in a copy
// that runs the same engine in the browser on sample data. See vite.config.js.
export { api } from '@kairos/api';
