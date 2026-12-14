import React, { useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, ShieldCheck, ArrowRight, X } from 'lucide-react';
import { apiRequest, fileToOptimizedDataUrl, setAuthToken } from '../lib/api';
import {
  AcademicYear,
  CampusCategory,
  Department,
  EVENT_CATEGORIES,
  EventCategory,
  PublicUserProfile,
} from '../types';
import { UserAvatar } from './EventPoster';

interface OnboardingAuthProps {
  departments: Department[];
  adminClaimed: boolean;
  adminPasscodeConfigured: boolean;
  onAuthenticated: (user: PublicUserProfile) => void;
}

export function OnboardingAuth({
  departments,
  adminClaimed,
  adminPasscodeConfigured,
  onAuthenticated,
}: OnboardingAuthProps) {
  const [mode, setMode] = useState<'register' | 'login' | 'admin'>('register');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Onboarding state
  const [name, setName] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [campusCategory, setCampusCategory] = useState<CampusCategory>('Intellect Engineering');
  const [department, setDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState<AcademicYear>('1st');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [avatarDataUrl, setAvatarDataUrl] = useState('');
  const [interests, setInterests] = useState<EventCategory[]>(['Technical', 'Cultural']);
  const [requestOrganizer, setRequestOrganizer] = useState(false);
  const [organizerNote, setOrganizerNote] = useState('');

  // Login state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Admin claim state
  const [adminPasscode, setAdminPasscode] = useState('');

  // Webcam capture modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredDepartments = useMemo(() => {
    return departments.filter((d) => d.campusCategory === campusCategory);
  }, [departments, campusCategory]);

  const activeDepartment = useMemo(() => {
    if (filteredDepartments.some((d) => d.name === department)) return department;
    return filteredDepartments[0]?.name || '';
  }, [filteredDepartments, department]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const optimized = await fileToOptimizedDataUrl(file, 640);
      setAvatarDataUrl(optimized);
    } catch (err: any) {
      setError(err.message || 'Could not process image.');
    }
  }

  async function openWebcam() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraFileInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      cameraFileInputRef.current?.click();
    }
  }

  function closeWebcam() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  function captureWebcamPhoto() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setAvatarDataUrl(canvas.toDataURL('image/jpeg', 0.85));
    closeWebcam();
  }

  function toggleInterest(cat: EventCategory) {
    setInterests((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  }

  async function handleSubmitRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUserProfile }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: {
            name,
            registerNumber,
            campusCategory,
            department: activeDepartment,
            academicYear,
            email,
            password,
            avatarDataUrl,
            interests,
            requestOrganizerAccess: requestOrganizer,
            organizerRequestNote: organizerNote,
          },
        }
      );
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUserProfile }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: {
            identifier: loginIdentifier,
            password: loginPassword,
          },
        }
      );
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitAdminClaim(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUserProfile }>(
        '/api/auth/claim-admin',
        {
          method: 'POST',
          body: {
            name,
            registerNumber,
            campusCategory,
            department: activeDepartment,
            email,
            password,
            passcode: adminPasscode,
            role: 'College Administrator',
          },
        }
      );
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'Administrator setup failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#E8E9DF] text-[#2E3D28] flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left editorial welcome panel */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-3xl bg-[#2E3D28] text-[#E8E9DF] p-7 sm:p-9">
          <div>
            <p className="font-display text-sm tracking-wide text-[#A9B887] font-semibold">
              CAMPUS COMMUNITY PLATFORM
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-balance">
              EVENT DROP
            </h1>
            <p className="mt-3 text-base text-[#E8E9DF]/85 leading-relaxed">
              Discover Events. Join Communities. Make Memories.
            </p>
            <p className="mt-5 text-sm text-[#E8E9DF]/75 leading-relaxed">
              Explore events across Intellect Engineering and Normal Engineering, register in one tap with your saved student profile, join event groups, collaborate on team roles, and celebrate participation with Event Drop Coins.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-[#E8E9DF]/15 space-y-3 text-sm text-[#E8E9DF]/85">
            <div className="flex items-center justify-between">
              <span>Campus Tracks</span>
              <span className="font-mono text-xs text-[#A9B887]">Intellect · Normal</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Timezone</span>
              <span className="font-mono text-xs text-[#A9B887]">Asia/Kolkata (IST)</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Device Experience</span>
              <span className="font-mono text-xs text-[#A9B887]">Android · iOS · Web</span>
            </div>
          </div>
        </div>

        {/* Right onboarding / login card */}
        <div className="lg:col-span-7 rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            {/* Segmented Mode Selector */}
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#E8E9DF] border border-[#2E3D28]/10">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 min-h-[44px] px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-[#2E3D28] text-[#E8E9DF]'
                    : 'text-[#2E3D28]/75 hover:text-[#2E3D28]'
                }`}
              >
                Student Onboarding
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 min-h-[44px] px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-[#2E3D28] text-[#E8E9DF]'
                    : 'text-[#2E3D28]/75 hover:text-[#2E3D28]'
                }`}
              >
                Sign In
              </button>
              {(!adminClaimed || adminPasscodeConfigured) && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin');
                    setError('');
                  }}
                  className={`flex-1 min-h-[44px] px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'admin'
                      ? 'bg-[#2E3D28] text-[#E8E9DF]'
                      : 'text-[#2E3D28]/75 hover:text-[#2E3D28]'
                  }`}
                >
                  Admin Setup
                </button>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-red-900/10 border border-red-900/25 px-4 py-3 text-sm text-red-950"
              >
                {error}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleSubmitLogin} className="mt-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold">Welcome back</h2>
                  <p className="mt-1 text-sm text-[#2E3D28]/70">
                    Sign in with your college email or register number to restore your saved profile.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">
                    College Email or Register Number
                  </label>
                  <input
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="arjun.r@college.edu or 24IE1042"
                    className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Password</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] rounded-xl bg-[#2E3D28] text-[#E8E9DF] font-medium text-sm flex items-center justify-center gap-2 hover:bg-[#2E3D28]/90 transition-colors disabled:opacity-60"
                >
                  <span>{loading ? 'Signing in...' : 'Sign In to EVENT DROP'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            )}

            {(mode === 'register' || mode === 'admin') && (
              <form
                onSubmit={mode === 'admin' ? handleSubmitAdminClaim : handleSubmitRegister}
                className="mt-6 space-y-4"
              >
                <div>
                  <h2 className="font-display text-xl font-semibold">
                    {mode === 'admin'
                      ? 'College Administrator First-Run Setup'
                      : 'Create your student profile'}
                  </h2>
                  <p className="mt-1 text-sm text-[#2E3D28]/70">
                    {mode === 'admin'
                      ? 'Set up the College Administrator account to approve events, manage departments, and assign organizer roles.'
                      : 'Enter your academic details once. EVENT DROP saves them for instant event registrations.'}
                  </p>
                </div>

                {/* Profile Picture Upload (Camera or Gallery) */}
                {mode === 'register' && (
                  <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-[#E8E9DF]/70 p-4 border border-[#2E3D28]/10">
                    <UserAvatar src={avatarDataUrl} name={name || 'Student'} size="lg" />
                    <div className="flex-1 min-w-[200px]">
                      <p className="text-sm font-medium">Profile Picture</p>
                      <p className="text-xs text-[#2E3D28]/70">
                        Take a photo with your camera or choose from gallery
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={openWebcam}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#E8E9DF]"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Camera</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => galleryInputRef.current?.click()}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#E8E9DF]"
                        >
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Gallery Upload</span>
                        </button>
                        <input
                          ref={galleryInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleFileSelect}
                          className="hidden"
                        />
                        <input
                          ref={cameraFileInputRef}
                          type="file"
                          accept="image/*"
                          capture="user"
                          onChange={handleFileSelect}
                          className="hidden"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      {mode === 'admin' ? 'Administrator Name' : 'Student Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Brindha Devi"
                      className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Register Number</label>
                    <input
                      type="text"
                      required={mode === 'register'}
                      value={registerNumber}
                      onChange={(e) => setRegisterNumber(e.target.value)}
                      placeholder="e.g. 24IE1042"
                      className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                    />
                  </div>
                </div>

                {/* Campus Category */}
                <div>
                  <label className="block text-sm font-medium mb-1.5">Campus Category</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Intellect Engineering', 'Normal Engineering'] as CampusCategory[]).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCampusCategory(cat)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium border transition-colors ${
                            campusCategory === cat
                              ? 'bg-[#A9B887]/45 border-[#2E3D28] text-[#2E3D28]'
                              : 'bg-white border-[#2E3D28]/15 text-[#2E3D28]/75 hover:bg-[#E8E9DF]/60'
                          }`}
                        >
                          {cat}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-sm font-medium mb-1">Department</label>
                    <select
                      value={activeDepartment}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                    >
                      {filteredDepartments.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  {mode === 'register' && (
                    <div>
                      <label className="block text-sm font-medium mb-1">Academic Year</label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['1st', '2nd', '3rd', '4th'] as AcademicYear[]).map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => setAcademicYear(yr)}
                            className={`min-h-[44px] rounded-xl text-sm font-medium border transition-colors ${
                              academicYear === yr
                                ? 'bg-[#2E3D28] border-[#2E3D28] text-[#E8E9DF]'
                                : 'bg-white border-[#2E3D28]/15 text-[#2E3D28]/80'
                            }`}
                          >
                            {yr}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-sm font-medium mb-1">College Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@college.edu"
                      className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                    />
                  </div>
                </div>

                {mode === 'admin' && adminPasscodeConfigured && (
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Administrator Passcode
                    </label>
                    <input
                      type="password"
                      required
                      value={adminPasscode}
                      onChange={(e) => setAdminPasscode(e.target.value)}
                      placeholder="Enter college administrator passcode"
                      className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                    />
                  </div>
                )}

                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium mb-1.5">
                        Interests (for AI Event Recommendations)
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {EVENT_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleInterest(cat)}
                            className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium border transition-colors ${
                              interests.includes(cat)
                                ? 'bg-[#A9B887]/45 border-[#2E3D28] text-[#2E3D28]'
                                : 'bg-white border-[#2E3D28]/15 text-[#2E3D28]/70'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#E8E9DF]/70 p-3.5 border border-[#2E3D28]/10">
                      <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={requestOrganizer}
                          onChange={(e) => setRequestOrganizer(e.target.checked)}
                          className="h-4 w-4 accent-[#2E3D28]"
                        />
                        <span>Request Community Head / Event Organizer access</span>
                      </label>
                      {requestOrganizer && (
                        <input
                          type="text"
                          value={organizerNote}
                          onChange={(e) => setOrganizerNote(e.target.value)}
                          placeholder="Community or club name (e.g., Mudra Arts / Code Guild)"
                          className="mt-2.5 w-full min-h-[40px] rounded-lg bg-white border border-[#2E3D28]/15 px-3 py-1.5 text-xs"
                        />
                      )}
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] rounded-xl bg-[#2E3D28] text-[#E8E9DF] font-medium text-sm flex items-center justify-center gap-2 hover:bg-[#2E3D28]/90 transition-colors disabled:opacity-60"
                >
                  {mode === 'admin' && <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                  <span>
                    {loading
                      ? 'Saving...'
                      : mode === 'admin'
                        ? 'Claim College Administrator Account'
                        : 'Save Profile & Enter EVENT DROP'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#F5F6F0] p-5 border border-[#2E3D28]/15">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-semibold text-base">Take Profile Photo</h3>
              <button
                type="button"
                onClick={closeWebcam}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-[#E8E9DF]"
                aria-label="Close camera"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full rounded-2xl bg-[#2E3D28] aspect-[4/3] object-cover"
            />
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={closeWebcam}
                className="flex-1 min-h-[44px] rounded-xl border border-[#2E3D28]/20 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={captureWebcamPhoto}
                className="flex-1 min-h-[44px] rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium"
              >
                Capture Photo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
