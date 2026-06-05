import MemoryVault from "@/components/MemoryVault";

export default function Home() {
  return (
    <main className="min-h-screen bg-gray-50 flex justify-center">
      <div className="w-full max-w-md h-screen relative bg-white shadow-2xl sm:border-x border-gray-200">
        <MemoryVault />
      </div>
    </main>
  );
}