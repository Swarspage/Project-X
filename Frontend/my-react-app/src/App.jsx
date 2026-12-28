import { BrowserRouter, Route, Routes } from "react-router-dom";
import SubmissionsPage from "./pages/SubmissionsPage";
import ReviewPage from "./pages/ReviewPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SubmissionsPage />} />
        <Route path="/submissions/:id" element={<ReviewPage />} />
      </Routes>
    </BrowserRouter>
  );
}
