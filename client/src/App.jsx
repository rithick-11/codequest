import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Home from './Home';
import ClassDashboard from './ClassDashboard';
import Admin from './Admin';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/class/:id" element={<ClassDashboard />} />
      <Route path="/admin" element={<Admin />} />
    </Routes>
  );
}