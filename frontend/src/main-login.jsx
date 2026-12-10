import React from "react";
import { createRoot } from "react-dom/client";
import { LoginPage } from "./authPages.jsx";
import "./styles.css";
import "./overrides.css";

createRoot(document.getElementById("root")).render(<React.StrictMode><LoginPage/></React.StrictMode>);
