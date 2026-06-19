import StudentProfileCard from './StudentProfileCard'
import LaptopVerificationCard from './LaptopVerificationCard'
import ClearanceVerificationCard from './ClearanceVerificationCard'

export default function VerificationGrid({
  record,
  clearanceState,
  onVerify,
  onEntry,
  onExit,
  onBlock,
  actionLoading,
}) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
      <StudentProfileCard record={record} />
      <LaptopVerificationCard
        record={record}
        clearanceState={clearanceState}
        onVerify={onVerify}
        onEntry={onEntry}
        onExit={onExit}
        onBlock={onBlock}
        actionLoading={actionLoading}
      />
      <ClearanceVerificationCard clearanceState={clearanceState} />
    </div>
  )
}
