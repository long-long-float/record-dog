import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import App from "./App";
import "./styles/globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import Layout from "./routes/layout";
import OptionsPage from "./routes/options";
import ProcessConfigsPage from "./routes/process-configs";
import Recorder from "./routes/recorder";
import RecordsPage from "./routes/records";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <BrowserRouter>
      <TooltipProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route element={<Recorder />}>
              <Route path="/" element={<App />} />
              <Route path="/records" element={<RecordsPage />} />
              <Route path="/process-configs" element={<ProcessConfigsPage />} />
              <Route path="/options" element={<OptionsPage />} />
            </Route>
          </Route>
        </Routes>
      </TooltipProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
