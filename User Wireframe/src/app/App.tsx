import { Volume2, Lightbulb, Circle, CheckCircle2, Menu, Play } from 'lucide-react';

export default function App() {
  return (
    <div className="size-full overflow-auto bg-[#FAFAF8] p-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-4xl mb-8 text-[#1A1A1A]">Aphasia Rehabilitation App — Patient Screens (Wireframes)</h1>
        <div className="grid grid-cols-2 gap-8">
          <Screen1Welcome />
          <Screen2FindExercise />
          <Screen3FindCorrect />
          <Screen4FindHint />
          <Screen5NameExercise />
          <Screen6Categorize />
          <Screen7SentenceComplete />
          <Screen8YesNo />
          <Screen9Match />
          <Screen10Sequence />
          <Screen11Finale />
        </div>
      </div>
    </div>
  );
}

function Screen1Welcome() {
  return (
    <ScreenContainer label="Screen 1 — Welcome">
      <div
        className="w-full h-full relative flex items-center justify-center"
        style={{
          background: 'linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.3)), url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNzY4IiBoZWlnaHQ9IjEwMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9Ijc2OCIgaGVpZ2h0PSIxMDI0IiBmaWxsPSIjRDRDNEMwIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjI0IiBmaWxsPSIjOEE4QThBIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj5QQVRJRU5UIFBIT1RPIChCTFVSUkVEKTwvdGV4dD48L3N2Zz4=)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        <div className="bg-white rounded-2xl p-10 shadow-lg max-w-md text-center">
          <h1 className="text-5xl mb-4 text-[#1A1A1A]">Bună, Maria!</h1>
          <p className="text-2xl text-gray-600 mb-8">Hai să explorăm împreună</p>
          <button className="w-32 h-32 rounded-full bg-[#D4725C] flex items-center justify-center mx-auto hover:bg-[#C66550] transition-colors shadow-lg">
            <Play className="w-12 h-12 text-white fill-white ml-1" />
          </button>
          <p className="text-gray-500 mt-4">Apasă pentru a începe</p>
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen2FindExercise() {
  return (
    <ScreenContainer label="Screen 2 — Scene: Find Exercise">
      <div
        className="w-full h-full relative"
        style={{
          background: 'url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNzY4IiBoZWlnaHQ9IjEwMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9Ijc2OCIgaGVpZ2h0PSIxMDI0IiBmaWxsPSIjRTVEOUNGIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjI0IiBmaWxsPSIjOEE4QThBIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj5QQVRJRU5UIEtJVENIRU4gUEhPVE88L3RleHQ+PC9zdmc+)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        {/* Top instruction bar */}
        <div className="absolute top-0 left-0 right-0 bg-black/50 backdrop-blur-sm rounded-b-2xl px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-4 flex-1">
            <Volume2 className="w-10 h-10 text-white cursor-pointer hover:text-[#D4725C]" />
            <h2 className="text-white text-3xl">Găsește cuțitul</h2>
          </div>
          <Lightbulb className="w-10 h-10 text-[#D4725C] cursor-pointer hover:text-[#E08873]" />
        </div>

        {/* Hotspot indicators */}
        <div className="absolute top-1/4 left-1/4 w-20 h-20 rounded-full border-4 border-white/30 shadow-lg" />
        <div className="absolute top-1/2 right-1/4 w-20 h-20 rounded-full border-4 border-white/30 shadow-lg" />
        <div className="absolute bottom-1/3 left-1/2 w-20 h-20 rounded-full border-4 border-white/30 shadow-lg" />

        {/* Progress dots */}
        <div className="absolute bottom-5 left-0 right-0 flex justify-center gap-3">
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white/40 shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white/40 shadow-lg" />
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen3FindCorrect() {
  return (
    <ScreenContainer label="Screen 3 — Scene: Find — Correct State">
      <div
        className="w-full h-full relative"
        style={{
          background: 'linear-gradient(rgba(0,0,0,0.2), rgba(0,0,0,0.2)), url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNzY4IiBoZWlnaHQ9IjEwMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9Ijc2OCIgaGVpZ2h0PSIxMDI0IiBmaWxsPSIjRTVEOUNGIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjI0IiBmaWxsPSIjOEE4QThBIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj5QQVRJRU5UIEtJVENIRU4gUEhPVE88L3RleHQ+PC9zdmc+)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        {/* Top instruction bar - success state */}
        <div className="absolute top-0 left-0 right-0 bg-[#4A9E6B]/80 backdrop-blur-sm rounded-b-2xl px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-4 flex-1">
            <Volume2 className="w-10 h-10 text-white cursor-pointer" />
            <h2 className="text-white text-3xl">Bravo! Cuțitul! 🎉</h2>
          </div>
        </div>

        {/* Correct hotspot with green glow */}
        <div className="absolute top-1/2 right-1/4">
          <div className="relative">
            <div className="w-24 h-24 rounded-full border-8 border-[#4A9E6B] shadow-2xl animate-pulse" />
            <CheckCircle2 className="absolute -bottom-2 -right-2 w-10 h-10 text-[#4A9E6B] fill-white" />
          </div>
        </div>

        {/* Progress dots */}
        <div className="absolute bottom-5 left-0 right-0 flex justify-center gap-3">
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white/40 shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white/40 shadow-lg" />
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen4FindHint() {
  return (
    <ScreenContainer label="Screen 4 — Scene: Find — Hint State">
      <div
        className="w-full h-full relative"
        style={{
          background: 'url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNzY4IiBoZWlnaHQ9IjEwMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9Ijc2OCIgaGVpZ2h0PSIxMDI0IiBmaWxsPSIjRTVEOUNGIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjI0IiBmaWxsPSIjOEE4QThBIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj5QQVRJRU5UIEtJVENIRU4gUEhPVE88L3RleHQ+PC9zdmc+)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        {/* Top instruction bar with hint */}
        <div className="absolute top-0 left-0 right-0 bg-black/50 backdrop-blur-sm rounded-b-2xl px-6 py-5">
          <div className="flex items-center gap-4 mb-3">
            <Volume2 className="w-10 h-10 text-white cursor-pointer" />
            <h2 className="text-white text-3xl">Găsește cuțitul</h2>
          </div>
          <div className="flex items-center gap-3 pl-14">
            <Lightbulb className="w-8 h-8 text-[#D4725C] fill-[#D4725C]" />
            <p className="text-white text-2xl">E pe blat, lângă pâine</p>
          </div>
        </div>

        {/* Dimmed distractors */}
        <div className="absolute top-1/4 left-1/4 w-20 h-20 rounded-full border-4 border-white/10 shadow-lg" />
        <div className="absolute bottom-1/3 left-1/2 w-20 h-20 rounded-full border-4 border-white/10 shadow-lg" />

        {/* Target hotspot with warm glow */}
        <div className="absolute top-1/2 right-1/4 w-20 h-20 rounded-full border-4 border-[#D4725C] shadow-2xl animate-pulse"
             style={{ boxShadow: '0 0 30px rgba(212, 114, 92, 0.6)' }} />

        {/* Progress dots */}
        <div className="absolute bottom-5 left-0 right-0 flex justify-center gap-3">
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white/40 shadow-lg" />
          <div className="w-4 h-4 rounded-full bg-white/40 shadow-lg" />
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen5NameExercise() {
  return (
    <ScreenContainer label="Screen 5 — Scene: Name Exercise">
      <div
        className="w-full h-full relative"
        style={{
          background: 'linear-gradient(rgba(0,0,0,0.1), rgba(0,0,0,0.3)), url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNzY4IiBoZWlnaHQ9IjEwMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9Ijc2OCIgaGVpZ2h0PSIxMDI0IiBmaWxsPSIjRTVEOUNGIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjI0IiBmaWxsPSIjOEE4QThBIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj5QQVRJRU5UIEtJVENIRU4gUEhPVE88L3RleHQ+PC9zdmc+)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        {/* Top instruction bar */}
        <div className="absolute top-0 left-0 right-0 bg-black/50 backdrop-blur-sm rounded-b-2xl px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-4 flex-1">
            <Volume2 className="w-10 h-10 text-white cursor-pointer" />
            <h2 className="text-white text-3xl">Ce este asta?</h2>
          </div>
          <Lightbulb className="w-10 h-10 text-[#D4725C] cursor-pointer" />
        </div>

        {/* Highlighted object indicator */}
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-32 h-32 rounded-full border-4 border-[#D4725C] shadow-2xl"
             style={{ boxShadow: '0 0 40px rgba(212, 114, 92, 0.7)' }} />

        {/* Answer panel */}
        <div className="absolute bottom-0 left-0 right-0 bg-black/50 backdrop-blur-sm rounded-t-3xl px-6 py-6">
          <div className="space-y-4">
            <button className="w-full h-20 bg-white rounded-xl flex items-center justify-center gap-3 hover:bg-gray-50 transition-colors shadow-lg">
              <Volume2 className="w-6 h-6 text-[#D4725C]" />
              <span className="text-2xl text-[#1A1A1A]">cuțit</span>
            </button>
            <button className="w-full h-20 bg-white rounded-xl flex items-center justify-center gap-3 hover:bg-gray-50 transition-colors shadow-lg">
              <Volume2 className="w-6 h-6 text-[#D4725C]" />
              <span className="text-2xl text-[#1A1A1A]">pâine</span>
            </button>
            <button className="w-full h-20 bg-white rounded-xl flex items-center justify-center gap-3 hover:bg-gray-50 transition-colors shadow-lg">
              <Volume2 className="w-6 h-6 text-[#D4725C]" />
              <span className="text-2xl text-[#1A1A1A]">farfurie</span>
            </button>
          </div>
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen6Categorize() {
  return (
    <ScreenContainer label="Screen 6 — Mini-Game: Categorize">
      <div className="w-full h-full bg-[#FAFAF8] p-6 flex flex-col">
        {/* Top instruction */}
        <div className="bg-white rounded-b-2xl px-6 py-5 shadow-md mb-8">
          <div className="flex items-center gap-4">
            <Volume2 className="w-10 h-10 text-[#D4725C] cursor-pointer" />
            <h2 className="text-3xl text-[#1A1A1A]">Pune fiecare lucru la locul lui</h2>
          </div>
        </div>

        {/* Objects to categorize */}
        <div className="flex justify-center gap-4 mb-8 flex-wrap">
          <ObjectCard emoji="🔪" label="cuțit" />
          <ObjectCard emoji="🍞" label="pâine" />
          <ObjectCard emoji="🍽️" label="farfurie" />
          <ObjectCard emoji="🥄" label="lingură" />
        </div>

        {/* Drop zones */}
        <div className="flex gap-4 mt-auto">
          <DropZone icon="🔪" label="Ustensile" color="border-[#D4725C]" />
          <DropZone icon="🍞" label="Alimente" color="border-[#4A9E6B]" />
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen7SentenceComplete() {
  return (
    <ScreenContainer label="Screen 7 — Mini-Game: Sentence Complete">
      <div className="w-full h-full bg-[#FAFAF8] p-6 flex flex-col justify-between">
        {/* Sentence with blank */}
        <div className="bg-white rounded-2xl px-8 py-10 shadow-md mt-12">
          <div className="flex items-center gap-4 justify-center flex-wrap">
            <Volume2 className="w-10 h-10 text-[#D4725C] cursor-pointer flex-shrink-0" />
            <p className="text-4xl text-[#1A1A1A] text-center">
              Tai pâinea cu{' '}
              <span className="inline-block min-w-[120px] border-4 border-dashed border-[#D4725C] rounded-xl px-4 py-2 mx-2">
                ___
              </span>
            </p>
          </div>
        </div>

        {/* Object options */}
        <div className="flex justify-center gap-6 mb-8">
          <ObjectChoiceCard emoji="🔪" label="cuțit" />
          <ObjectChoiceCard emoji="🍽️" label="farfurie" />
          <ObjectChoiceCard emoji="🍞" label="pâine" />
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen8YesNo() {
  return (
    <ScreenContainer label="Screen 8 — Mini-Game: Yes/No">
      <div className="w-full h-full bg-[#FAFAF8] p-6 flex flex-col justify-center items-center gap-8">
        {/* Question */}
        <div className="bg-white rounded-2xl px-8 py-6 shadow-md">
          <div className="flex items-center gap-4 justify-center">
            <Volume2 className="w-10 h-10 text-[#D4725C] cursor-pointer" />
            <h2 className="text-4xl text-[#1A1A1A]">Tăiem cu cuțitul?</h2>
          </div>
        </div>

        {/* Object image */}
        <div className="bg-white rounded-2xl p-8 shadow-md">
          <div className="w-52 h-52 flex items-center justify-center text-8xl">
            🔪
          </div>
          <p className="text-center text-2xl mt-4 text-[#1A1A1A]">cuțitul</p>
        </div>

        {/* Yes/No buttons */}
        <div className="flex gap-4 w-full max-w-2xl">
          <button className="flex-1 h-24 bg-[#4A9E6B] text-white rounded-2xl text-3xl hover:bg-[#3E8A5B] transition-colors shadow-lg flex items-center justify-center gap-3">
            <CheckCircle2 className="w-10 h-10" />
            DA
          </button>
          <button className="flex-1 h-24 bg-[#D94F4F] text-white rounded-2xl text-3xl hover:bg-[#C23E3E] transition-colors shadow-lg flex items-center justify-center gap-3">
            <Circle className="w-10 h-10" />
            NU
          </button>
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen9Match() {
  return (
    <ScreenContainer label="Screen 9 — Mini-Game: Match">
      <div className="w-full h-full bg-[#FAFAF8] p-6 flex flex-col">
        {/* Top instruction */}
        <div className="bg-white rounded-2xl px-6 py-5 shadow-md mb-8">
          <div className="flex items-center gap-4">
            <Volume2 className="w-10 h-10 text-[#D4725C] cursor-pointer" />
            <h2 className="text-3xl text-[#1A1A1A]">Leagă cuvântul de poză</h2>
          </div>
        </div>

        {/* Match grid */}
        <div className="flex gap-10 justify-center items-start flex-1">
          {/* Left column - words */}
          <div className="flex flex-col gap-5">
            <WordButton word="cuțit" />
            <WordButton word="pâine" />
            <WordButton word="farfurie" />
          </div>

          {/* Right column - images */}
          <div className="flex flex-col gap-5">
            <ImageCard emoji="🔪" />
            <ImageCard emoji="🍞" />
            <ImageCard emoji="🍽️" />
          </div>
        </div>
      </div>
    </ScreenContainer>
  );
}

function Screen10Sequence() {
  return (
    <ScreenContainer label="Screen 10 — Mini-Game: Sequence">
      <div className="w-full h-full bg-[#FAFAF8] p-6 flex flex-col">
        {/* Top instruction */}
        <div className="bg-white rounded-2xl px-6 py-5 shadow-md mb-4">
          <div className="flex items-center gap-4 mb-2">
            <Volume2 className="w-10 h-10 text-[#D4725C] cursor-pointer" />
            <h2 className="text-3xl text-[#1A1A1A]">Pune în ordine!</h2>
          </div>
          <p className="text-xl text-gray-600 pl-14">Cum faci o felie de pâine cu unt?</p>
        </div>

        {/* Sequence cards */}
        <div className="flex flex-col gap-4 flex-1 my-6">
          <SequenceCard emoji="🍞" step="Ia pâinea" />
          <SequenceCard emoji="🔪" step="Taie o felie" />
          <SequenceCard emoji="🧈" step="Pune unt pe felie" />
        </div>

        {/* Done button */}
        <button className="w-full h-16 bg-[#D4725C] text-white rounded-2xl text-2xl hover:bg-[#C66550] transition-colors shadow-lg">
          Gata!
        </button>
      </div>
    </ScreenContainer>
  );
}

function Screen11Finale() {
  return (
    <ScreenContainer label="Screen 11 — Finale">
      <div
        className="w-full h-full relative flex items-center justify-center"
        style={{
          background: 'linear-gradient(rgba(255,255,255,0.1), rgba(255,255,255,0.1)), url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNzY4IiBoZWlnaHQ9IjEwMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9Ijc2OCIgaGVpZ2h0PSIxMDI0IiBmaWxsPSIjRjBFOEU0Ii8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjI0IiBmaWxsPSIjQUFBQUFBIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj5QQVRJRU5UIFBIT1RPIChCTFVSUkVEIEJSSUdIVCk8L3RleHQ+PC9zdmc+)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        <div className="bg-white rounded-3xl p-10 shadow-xl max-w-lg">
          <h1 className="text-5xl mb-3 text-[#1A1A1A] text-center">Bravo, Maria! 🎉</h1>
          <p className="text-2xl text-gray-600 mb-8 text-center">Ai terminat!</p>

          {/* Stats */}
          <div className="space-y-4 mb-8">
            <div className="flex items-center gap-4 text-xl">
              <span className="text-3xl">⭐</span>
              <span className="text-[#1A1A1A]">8 din 10 corecte</span>
            </div>
            <div className="flex items-center gap-4 text-xl">
              <span className="text-3xl">💡</span>
              <span className="text-[#1A1A1A]">3 indicii folosite</span>
            </div>
            <div className="flex items-center gap-4 text-xl">
              <span className="text-3xl">⏱️</span>
              <span className="text-[#1A1A1A]">11 minute</span>
            </div>
          </div>

          <button className="w-full h-16 border-4 border-[#D4725C] text-[#D4725C] rounded-2xl text-2xl hover:bg-[#D4725C] hover:text-white transition-colors mb-3">
            Încă o dată
          </button>
          <p className="text-center text-gray-500 text-sm">Sau închide această pagină</p>
        </div>
      </div>
    </ScreenContainer>
  );
}

// Helper Components

function ScreenContainer({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col">
      <div className="bg-[#1A1A1A] text-white px-4 py-2 text-sm rounded-t-lg">{label}</div>
      <div className="w-[768px] h-[1024px] border-4 border-[#1A1A1A] rounded-b-lg overflow-hidden bg-white shadow-xl">
        {children}
      </div>
    </div>
  );
}

function ObjectCard({ emoji, label }: { emoji: string; label: string }) {
  return (
    <div className="bg-white rounded-xl p-4 shadow-md cursor-move hover:shadow-lg transition-shadow w-32">
      <div className="text-5xl text-center mb-2">{emoji}</div>
      <p className="text-center text-lg text-[#1A1A1A]">{label}</p>
    </div>
  );
}

function ObjectChoiceCard({ emoji, label }: { emoji: string; label: string }) {
  return (
    <button className="bg-white rounded-xl p-6 shadow-md hover:shadow-xl transition-all hover:border-4 hover:border-[#D4725C] w-40 h-52">
      <div className="text-6xl text-center mb-3">{emoji}</div>
      <p className="text-center text-xl text-[#1A1A1A]">{label}</p>
    </button>
  );
}

function DropZone({ icon, label, color }: { icon: string; label: string; color: string }) {
  return (
    <div className={`flex-1 h-52 border-4 border-dashed ${color} rounded-2xl flex flex-col items-center justify-center gap-3 bg-white/50`}>
      <span className="text-5xl">{icon}</span>
      <span className="text-2xl text-[#1A1A1A]">{label}</span>
    </div>
  );
}

function WordButton({ word }: { word: string }) {
  return (
    <button className="bg-white rounded-xl px-8 py-5 shadow-md hover:shadow-lg hover:border-4 hover:border-[#D4725C] transition-all min-w-[200px] flex items-center justify-center gap-3">
      <Volume2 className="w-6 h-6 text-[#D4725C]" />
      <span className="text-2xl text-[#1A1A1A]">{word}</span>
    </button>
  );
}

function ImageCard({ emoji }: { emoji: string }) {
  return (
    <div className="bg-white rounded-xl p-6 shadow-md hover:shadow-lg hover:border-4 hover:border-[#D4725C] transition-all w-32 h-24 flex items-center justify-center cursor-pointer">
      <span className="text-5xl">{emoji}</span>
    </div>
  );
}

function SequenceCard({ emoji, step }: { emoji: string; step: string }) {
  return (
    <div className="bg-white rounded-xl px-6 py-5 shadow-md flex items-center gap-4 cursor-move hover:shadow-lg transition-shadow">
      <div className="text-4xl w-14 h-14 flex items-center justify-center">{emoji}</div>
      <span className="text-xl text-[#1A1A1A] flex-1">{step}</span>
      <Menu className="w-8 h-8 text-gray-400" />
    </div>
  );
}