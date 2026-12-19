
import { Routes, Route } from 'react-router-dom';
import Home from './Home';
import ClassDashboard from './ClassDashboard';
import Admin from './Admin';
import QuestionBank from './QuestionBank';
import AdminGate from './AdminGate';
import Rules from './Rules';
import PreviousQuestions from './PreviousQuestions';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />

      <Route path="/class/:id" element={<ClassDashboard />} />

      <Route
        path="/class/:id/previous-questions"
        element={<PreviousQuestions />}
      />

      <Route path="/rules" element={<Rules />} />

      <Route
        path="/admin"
        element={<AdminGate><Admin /></AdminGate>}
      />

      <Route
        path="/admin/questions"
        element={<AdminGate><QuestionBank /></AdminGate>}
      />
    </Routes>
  );
}
