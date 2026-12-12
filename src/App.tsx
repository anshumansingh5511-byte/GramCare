import React from 'react';
import { ConflictModal } from './components/ConflictModal';
import { OutboxModal } from './components/OutboxModal';
import { PinLockOverlay } from './components/PinLockOverlay';
import { GramCareProvider, useGramCare } from './context/GramCareContext';
import { CarePlanScreen } from './screens/CarePlanScreen';
import { ConsultRoomScreen } from './screens/ConsultRoomScreen';
import { FrontlineQueueScreen } from './screens/FrontlineQueueScreen';
import { LoginScreen } from './screens/LoginScreen';
import { OfflineTriageScreen } from './screens/OfflineTriageScreen';
import { PatientHomeScreen } from './screens/patient/PatientHomeScreen';
import { SpecialistHubScreen } from './screens/SpecialistHubScreen';

const GramCareShell: React.FC = () => {
  const { session, triageMode, openNewTriage, openEditTriage } = useGramCare();

  const renderScreen = () => {
    if (!session.isAuthenticated || session.activeRoute === 'login') {
      return <LoginScreen />;
    }

    if (session.role === 'patient') {
      switch (session.activeRoute) {
        case 'patient-triage':
          return (
            <OfflineTriageScreen
              scope="patient"
              mode="edit"
              patientId={session.patientId}
            />
          );
        case 'patient-consult':
          return <ConsultRoomScreen scope="patient" />;
        case 'patient-medicines':
          return <CarePlanScreen scope="patient" />;
        case 'patient-home':
        default:
          return <PatientHomeScreen />;
      }
    }

    if (session.role === 'doctor') {
      return <SpecialistHubScreen />;
    }

    // Health Worker (CHW) dedicated pages
    switch (session.activeRoute) {
      case 'worker-triage':
        return (
          <OfflineTriageScreen
            scope="worker"
            mode={triageMode}
            patientId={triageMode === 'edit' ? session.selectedPatientId : undefined}
          />
        );
      case 'worker-consult':
        return <ConsultRoomScreen scope="worker" />;
      case 'worker-plans':
        return <CarePlanScreen scope="worker" />;
      case 'worker-queue':
      default:
        return (
          <FrontlineQueueScreen
            onStartNewTriage={openNewTriage}
            onEditPatientTriage={openEditTriage}
          />
        );
    }
  };

  return (
    <>
      {renderScreen()}
      <OutboxModal />
      <ConflictModal />
      <PinLockOverlay />
    </>
  );
};

export const App: React.FC = () => (
  <GramCareProvider>
    <GramCareShell />
  </GramCareProvider>
);

export default App;
