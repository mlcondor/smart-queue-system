import axios from "axios";

/* The backend runs on port 5000 of the same computer that serves
   this page. Using the page's own hostname (not "localhost") lets
   phones on the branch Wi-Fi reach the backend too.
   Set REACT_APP_API_URL to override, e.g. when hosted online. */
const API = axios.create({
  baseURL:
    process.env.REACT_APP_API_URL ||
    `${window.location.protocol}//${window.location.hostname}:5000`,
});

export default API;
