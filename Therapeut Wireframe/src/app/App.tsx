import { useState } from "react";
import { Input } from "./components/ui/input";
import { Button } from "./components/ui/button";
import { Upload, X, Copy, Loader2, ArrowUp, Paperclip, Edit2, Image } from "lucide-react";

export default function App() {
  const [conversationStep, setConversationStep] = useState<'empty' | 'profile' | 'uploads' | 'loading' | 'complete'>('empty');
  const [inputValue, setInputValue] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [audioFile, setAudioFile] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleSendMessage = () => {
    if (inputValue.trim()) {
      setConversationStep('profile');
      setInputValue("");
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      const newPhotos = Array.from(files).map(file => URL.createObjectURL(file));
      setPhotos(prev => [...prev, ...newPhotos].slice(0, 8));
    }
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAudioFile(URL.createObjectURL(file));
    }
  };

  const removePhoto = (index: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const generateSession = () => {
    setConversationStep('loading');
    setTimeout(() => {
      setConversationStep('complete');
    }, 3000);
  };

  const copyLink = () => {
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#FAFAF8' }}>
      <div className="max-w-[720px] mx-auto w-full px-6 flex flex-col h-screen">
        {/* Header */}
        <header className="py-6">
          <h1 className="text-lg" style={{ color: '#1A1A1A' }}>Aphasia Rehab Tool</h1>
        </header>

        {/* Chat Container */}
        <div className="flex-1 overflow-y-auto pb-6 space-y-4">
          {/* Initial System Message */}
          <div className="flex justify-start">
            <div
              className="max-w-[85%] p-5 rounded-xl"
              style={{
                backgroundColor: '#F5F3EF',
                borderTopLeftRadius: '4px'
              }}
            >
              <p style={{ color: '#1A1A1A', lineHeight: '1.6' }}>
                👋 Hi! Tell me about your patient — name, age, type of aphasia, what they used to do, what you'd like to focus on. As much or as little as you want.
              </p>
            </div>
          </div>

          {/* User Message (only show after profile step) */}
          {conversationStep !== 'empty' && (
            <div className="flex justify-end">
              <div
                className="max-w-[85%] p-5 rounded-xl"
                style={{
                  backgroundColor: '#D4725C',
                  color: 'white',
                  borderTopRightRadius: '4px'
                }}
              >
                <p style={{ lineHeight: '1.6' }}>
                  Maria, 62 years old, she was a professional chef for 30 years. Anomic aphasia. I want to focus on kitchen vocabulary, easy difficulty.
                </p>
              </div>
            </div>
          )}

          {/* System Response with Extracted Card */}
          {conversationStep !== 'empty' && (
            <div className="flex justify-start">
              <div
                className="max-w-[85%] p-5 rounded-xl space-y-4"
                style={{
                  backgroundColor: '#F5F3EF',
                  borderTopLeftRadius: '4px'
                }}
              >
                <p style={{ color: '#1A1A1A', lineHeight: '1.6' }}>
                  Got it! Here's what I understood:
                </p>

                {/* Embedded Profile Card */}
                <div
                  className="bg-white p-5 rounded-lg space-y-3"
                  style={{ border: '1px solid #E5E5E3' }}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-base" style={{ color: '#1A1A1A' }}>Maria, 62</p>
                    </div>
                    <button className="p-1 hover:bg-gray-100 rounded">
                      <Edit2 className="w-4 h-4" style={{ color: '#6B6B6B' }} />
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-xs" style={{ color: '#6B6B6B' }}>Aphasia type</span>
                      <span className="text-sm" style={{ color: '#1A1A1A' }}>Anomic</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs" style={{ color: '#6B6B6B' }}>Difficulty</span>
                      <span className="text-sm" style={{ color: '#1A1A1A' }}>Easy</span>
                    </div>
                    <div className="flex justify-between items-start">
                      <span className="text-xs" style={{ color: '#6B6B6B' }}>Focus areas</span>
                      <div className="flex gap-2">
                        <span
                          className="px-3 py-1 rounded-full text-xs"
                          style={{ backgroundColor: '#D4725C', color: 'white' }}
                        >
                          Kitchen
                        </span>
                        <span
                          className="px-3 py-1 rounded-full text-xs"
                          style={{ backgroundColor: '#D4725C', color: 'white' }}
                        >
                          Cooking
                        </span>
                      </div>
                    </div>
                    <div className="flex justify-between items-start">
                      <span className="text-xs" style={{ color: '#6B6B6B' }}>Notes</span>
                      <span className="text-sm text-right" style={{ color: '#1A1A1A', maxWidth: '60%' }}>
                        Professional chef, 30 years
                      </span>
                    </div>
                  </div>
                </div>

                <p style={{ color: '#1A1A1A', lineHeight: '1.6' }}>
                  Does this look right? If yes, upload 3-8 photos from her environment.
                </p>
              </div>
            </div>
          )}

          {/* Upload Zones (show after profile confirmation) */}
          {(conversationStep === 'profile' || conversationStep === 'uploads' || conversationStep === 'loading' || conversationStep === 'complete') && (
            <div className="flex justify-start">
              <div
                className="max-w-[85%] w-full p-5 rounded-xl space-y-4"
                style={{
                  backgroundColor: '#F5F3EF',
                  borderTopLeftRadius: '4px'
                }}
              >
                {/* Photos Card */}
                <div
                  className="bg-white p-5 rounded-lg"
                  style={{ border: '1px solid #E5E5E3' }}
                >
                  <h3 className="text-sm mb-3" style={{ color: '#1A1A1A' }}>Photos</h3>

                  <div className="relative mb-3">
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => {
                        handlePhotoUpload(e);
                        setConversationStep('uploads');
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                      id="photo-upload"
                    />
                    <label
                      htmlFor="photo-upload"
                      className="flex flex-col items-center justify-center p-6 rounded-lg border-2 border-dashed cursor-pointer transition-colors hover:bg-gray-50"
                      style={{ borderColor: '#E0E0E0' }}
                    >
                      <Image className="w-6 h-6 mb-2" style={{ color: '#6B6B6B' }} />
                      <p className="text-xs" style={{ color: '#1A1A1A' }}>
                        Drag photos here or click to browse
                      </p>
                      <p className="text-xs mt-1" style={{ color: '#6B6B6B' }}>
                        Clear, well-lit photos with multiple visible objects
                      </p>
                    </label>
                  </div>

                  {photos.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {photos.map((photo, index) => (
                        <div key={index} className="relative w-16 h-16 rounded-lg overflow-hidden group">
                          <img src={photo} alt={`Photo ${index + 1}`} className="w-full h-full object-cover" />
                          <button
                            onClick={() => removePhoto(index)}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Family Voice Card */}
                <div
                  className="bg-white p-5 rounded-lg"
                  style={{ border: '1px solid #E5E5E3' }}
                >
                  <div className="flex items-center gap-2 mb-3">
                    <h3 className="text-sm" style={{ color: '#1A1A1A' }}>Family Voice</h3>
                    <span
                      className="text-xs px-2 py-0.5 rounded"
                      style={{ backgroundColor: '#F5F5F4', color: '#6B6B6B' }}
                    >
                      Optional
                    </span>
                  </div>

                  <div className="relative">
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={handleAudioUpload}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                      id="audio-upload"
                    />
                    <label
                      htmlFor="audio-upload"
                      className="flex flex-col items-center justify-center p-4 rounded-lg border-2 border-dashed cursor-pointer transition-colors hover:bg-gray-50"
                      style={{ borderColor: '#E0E0E0' }}
                    >
                      <Upload className="w-5 h-5 mb-1" style={{ color: '#6B6B6B' }} />
                      <p className="text-xs" style={{ color: '#6B6B6B' }}>
                        30 seconds of a family member speaking naturally
                      </p>
                    </label>
                  </div>

                  {audioFile && (
                    <div className="mt-3 p-2 rounded flex items-center gap-2" style={{ backgroundColor: '#F5F5F4' }}>
                      <div className="flex-1 h-6 rounded" style={{ backgroundColor: '#E0E0E0' }}>
                        <div className="h-full w-1/3 rounded" style={{ backgroundColor: '#D4725C' }}></div>
                      </div>
                      <button onClick={() => setAudioFile(null)}>
                        <X className="w-4 h-4" style={{ color: '#6B6B6B' }} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Ready to Generate */}
          {(conversationStep === 'uploads' || conversationStep === 'loading' || conversationStep === 'complete') && photos.length > 0 && (
            <div className="flex justify-start">
              <div
                className="max-w-[85%] p-5 rounded-xl space-y-4"
                style={{
                  backgroundColor: '#F5F3EF',
                  borderTopLeftRadius: '4px'
                }}
              >
                <p style={{ color: '#1A1A1A', lineHeight: '1.6' }}>
                  {photos.length} photos uploaded. Ready to generate Maria's session.
                </p>

                {conversationStep === 'uploads' && (
                  <>
                    <Button
                      onClick={generateSession}
                      className="w-full h-14 rounded-lg text-base"
                      style={{
                        backgroundColor: '#D4725C',
                        color: 'white'
                      }}
                    >
                      Generate Session
                    </Button>
                    <p className="text-xs text-center" style={{ color: '#6B6B6B' }}>
                      Usually takes 30-60 seconds
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Loading State */}
          {conversationStep === 'loading' && (
            <div className="flex justify-start">
              <div
                className="max-w-[85%] p-5 rounded-xl"
                style={{
                  backgroundColor: '#F5F3EF',
                  borderTopLeftRadius: '4px'
                }}
              >
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 animate-spin" style={{ color: '#D4725C' }} />
                  <div style={{ color: '#1A1A1A', lineHeight: '1.8' }}>
                    <p>Analyzing Maria's photos...</p>
                    <p>Identifying objects...</p>
                    <p>Building exercises...</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Complete State */}
          {conversationStep === 'complete' && (
            <>
              <div className="flex justify-start">
                <div
                  className="max-w-[85%] p-5 rounded-xl"
                  style={{
                    backgroundColor: '#F5F3EF',
                    borderTopLeftRadius: '4px'
                  }}
                >
                  <p className="mb-4" style={{ color: '#1A1A1A', lineHeight: '1.6' }}>
                    Maria's session is ready! 🎉
                  </p>

                  {/* Result Card */}
                  <div
                    className="bg-white p-6 rounded-lg space-y-4"
                    style={{
                      border: '1px solid #E5E5E3',
                      borderLeftWidth: '3px',
                      borderLeftColor: '#4A9E6B'
                    }}
                  >
                    <h3 className="text-base" style={{ color: '#1A1A1A' }}>Session Summary</h3>

                    <div className="flex items-center gap-3 text-sm" style={{ color: '#6B6B6B' }}>
                      <span>2 scenes</span>
                      <span>•</span>
                      <span>4 mini-games</span>
                      <span>•</span>
                      <span>~12 minutes</span>
                    </div>

                    <div>
                      <h4 className="text-xs mb-2" style={{ color: '#6B6B6B' }}>Scenes:</h4>
                      <div className="space-y-2">
                        <div className="flex items-center gap-3 p-2 rounded" style={{ backgroundColor: '#FAFAF8' }}>
                          <div className="w-12 h-12 rounded bg-gray-200 flex items-center justify-center text-xs">🍳</div>
                          <span className="text-sm" style={{ color: '#1A1A1A' }}>Kitchen — 3 exercises</span>
                        </div>
                        <div className="flex items-center gap-3 p-2 rounded" style={{ backgroundColor: '#FAFAF8' }}>
                          <div className="w-12 h-12 rounded bg-gray-200 flex items-center justify-center text-xs">🛋️</div>
                          <span className="text-sm" style={{ color: '#1A1A1A' }}>Living room — 2 exercises</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-xs mb-2" style={{ color: '#6B6B6B' }}>Mini-games:</h4>
                      <div className="space-y-1.5 text-sm" style={{ color: '#1A1A1A' }}>
                        <p>🔪 Categorize utensils vs food</p>
                        <p>📝 Complete the sentence</p>
                        <p>✅ Yes/No questions</p>
                        <p>🔗 Match word to image</p>
                      </div>
                    </div>

                    <div className="pt-4 border-t space-y-3" style={{ borderColor: '#E5E5E3' }}>
                      <div className="flex gap-2">
                        <Input
                          value="rehab.app/session/abc123"
                          readOnly
                          className="flex-1 h-10 rounded-lg text-sm"
                          style={{ borderColor: '#E0E0E0', backgroundColor: '#F9F9F8' }}
                        />
                        <Button
                          onClick={copyLink}
                          variant="outline"
                          className="h-10 px-3 rounded-lg"
                          style={{ borderColor: '#E0E0E0' }}
                        >
                          {copiedLink ? '✓' : <Copy className="w-4 h-4" />}
                        </Button>
                      </div>

                      <div className="flex gap-3">
                        <Button
                          variant="outline"
                          className="flex-1 h-10 rounded-lg"
                          style={{ borderColor: '#E0E0E0' }}
                        >
                          Preview
                        </Button>
                        <Button
                          className="flex-1 h-10 rounded-lg"
                          style={{ backgroundColor: '#D4725C', color: 'white' }}
                        >
                          Send to Patient
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-start">
                <div
                  className="max-w-[85%] p-5 rounded-xl"
                  style={{
                    backgroundColor: '#F5F3EF',
                    borderTopLeftRadius: '4px'
                  }}
                >
                  <p style={{ color: '#1A1A1A', lineHeight: '1.6' }}>
                    Want me to adjust anything? You can also preview before sending.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sticky Input Bar */}
        <div
          className="py-4 border-t"
          style={{
            borderColor: '#E5E5E3',
            backgroundColor: '#FAFAF8'
          }}
        >
          <div className="flex items-center gap-3">
            <div className="flex-1 relative">
              <Input
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                placeholder="Describe your patient..."
                className="h-12 rounded-lg pr-12"
                style={{ borderColor: '#E0E0E0' }}
              />
              <button className="absolute right-3 top-1/2 -translate-y-1/2">
                <Paperclip className="w-5 h-5" style={{ color: '#6B6B6B' }} />
              </button>
            </div>
            {inputValue.trim() && (
              <Button
                onClick={handleSendMessage}
                className="h-12 w-12 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: '#D4725C', color: 'white' }}
              >
                <ArrowUp className="w-5 h-5" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}