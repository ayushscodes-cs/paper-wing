import React, { useState } from 'react';
import { FlightExperience } from './components/FlightExperience';
import { ProbeLab } from './components/ProbeLab';

export const App: React.FC = () => {
  const [view, setView] = useState<'flight' | 'probe'>('flight');

  if (view === 'probe') {
    return (
      <div>
        <div className="view-switch-bar">
          <button type="button" className="btn-primary" onClick={() => setView('flight')}>
            ← Return to Paper Wing Flight Studio
          </button>
        </div>
        <ProbeLab />
      </div>
    );
  }

  return <FlightExperience onOpenProbeLab={() => setView('probe')} />;
};

export default App;
