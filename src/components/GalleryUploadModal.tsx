/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Upload,
  Video,
  Image as ImageIcon,
  Trash2,
  Check,
  Lock,
  Film,
  Plus,
  Copy,
  Sparkles,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  LogOut,
  UserCheck,
} from 'lucide-react';
import {
  CustomMediaItem,
  saveCustomMedia,
  deleteCustomMedia,
  processImageFile,
  readVideoFile,
} from '../utils/galleryStorage.ts';

const luxuryEase: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface GalleryUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  customItems: CustomMediaItem[];
  onRefresh: () => void;
}

export default function GalleryUploadModal({
  isOpen,
  onClose,
  customItems,
  onRefresh,
}: GalleryUploadModalProps) {
  // Official Member Authentication State (persisted in storage)
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      sessionStorage.getItem('philo_official_member_auth') === 'true' ||
      localStorage.getItem('philo_official_member_auth') === 'true'
    );
  });

  const [memberName, setMemberName] = useState<string>(() => {
    if (typeof window === 'undefined') return 'Official Stylist';
    return (
      sessionStorage.getItem('philo_official_member_name') ||
      localStorage.getItem('philo_official_member_name') ||
      'Official Stylist'
    );
  });

  const [memberBranch, setMemberBranch] = useState<string>(() => {
    if (typeof window === 'undefined') return 'Lake Town';
    return (
      sessionStorage.getItem('philo_official_member_branch') ||
      localStorage.getItem('philo_official_member_branch') ||
      'Lake Town'
    );
  });

  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Tab: 'photo' | 'video' | 'manage' | 'instructions'
  const [activeTab, setActiveTab] = useState<'photo' | 'video' | 'manage' | 'instructions'>('photo');

  // Form State
  const [sourceMode, setSourceMode] = useState<'file' | 'url'>('file');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tag, setTag] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // In-modal delete confirmation state (No blocked window.confirm popups)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Official Member Login / Key Verification
  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pinInput.trim();
    // Authorized passkey for Philo official members
    if (cleanPin === 'PHILO@123' || cleanPin.toUpperCase() === 'PHILO@123') {
      setIsUnlocked(true);
      setPinError('');
      const storage = rememberMe ? localStorage : sessionStorage;
      storage.setItem('philo_official_member_auth', 'true');
      storage.setItem('philo_official_member_name', memberName.trim() || 'Official Stylist');
      storage.setItem('philo_official_member_branch', memberBranch);
    } else {
      setPinError('Invalid Passkey. Please enter the correct official member key.');
    }
  };

  const handleSignOut = () => {
    setIsUnlocked(false);
    sessionStorage.removeItem('philo_official_member_auth');
    localStorage.removeItem('philo_official_member_auth');
    setPinInput('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    try {
      if (activeTab === 'photo') {
        const compressed = await processImageFile(file);
        setPreviewUrl(compressed);
      } else {
        // Video file
        const videoData = await readVideoFile(file);
        setPreviewUrl(videoData);
      }
    } catch (err) {
      console.error('File read error', err);
      alert('Unable to load file. Please try another image or video format.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentMediaUrl = sourceMode === 'file' ? previewUrl : externalUrl.trim();

    if (!currentMediaUrl) {
      alert('Please upload a file or enter a valid media URL.');
      return;
    }

    if (!title.trim()) {
      alert('Please enter a title for this gallery item.');
      return;
    }

    setIsProcessing(true);
    try {
      const isVideo = activeTab === 'video';
      const defaultTag = isVideo ? 'Studio Reel' : 'Client Makeover';

      const newItem: CustomMediaItem = {
        id: `studio_upload_${Date.now()}`,
        type: isVideo ? 'video' : 'photo',
        title: title.trim(),
        category: 'Studio Showcase',
        description: description.trim() || `Curated transformation by ${memberName} at PHILO ${memberBranch}.`,
        mediaUrl: currentMediaUrl,
        fallbackUrl: currentMediaUrl,
        thumbnailUrl: isVideo ? undefined : currentMediaUrl,
        uploadedAt: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        author: memberName,
        tag: tag.trim() || `${memberBranch} · ${defaultTag}`,
      };

      await saveCustomMedia(newItem);
      onRefresh();

      setSuccessMessage('Published to gallery with Official Member verification!');
      setTitle('');
      setDescription('');
      setTag('');
      setExternalUrl('');
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      setTimeout(() => {
        setSuccessMessage('');
        setActiveTab('manage');
      }, 1200);
    } catch (err) {
      console.error('Save media error', err);
      alert('Error publishing media. Please check file format.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Direct deletion without window.confirm
  const executeDelete = async (id: string) => {
    try {
      await deleteCustomMedia(id);
      setConfirmDeleteId(null);
      onRefresh();
    } catch (err) {
      console.error('Delete error', err);
    }
  };

  const copyExportJSON = () => {
    const json = JSON.stringify(customItems, null, 2);
    navigator.clipboard.writeText(json);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 3000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-xs overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 20 }}
        transition={{ duration: 0.35, ease: luxuryEase }}
        className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full shadow-2xl border border-[#D8C4B8]/40 overflow-hidden my-auto"
      >
        {/* Modal Header */}
        <div className="bg-[#320805] text-white p-5 sm:p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#83453B]/50 flex items-center justify-center text-[#E2B6A3]">
              <ShieldCheck size={22} />
            </div>
            <div>
              <span className="text-[10px] tracking-[0.24em] uppercase text-[#E2B6A3] font-semibold block">
                Official Member Portal
              </span>
              <h3 className="text-lg sm:text-xl font-heading uppercase tracking-wide">
                Studio Gallery Manager
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isUnlocked && (
              <button
                type="button"
                onClick={handleSignOut}
                className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-[#E2B6A3] hover:text-white bg-white/10 hover:bg-white/20 py-1.5 px-3 rounded-full transition-colors cursor-pointer"
                title="Sign out of Official Member mode"
              >
                <LogOut size={12} />
                <span>Sign Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-white/70 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Official Member Authentication Gate */}
        {!isUnlocked ? (
          <div className="p-6 sm:p-9 text-center max-w-md mx-auto">
            <div className="w-14 h-14 rounded-full bg-[#FAF7F5] border border-[#E5DDD7] text-[#83453B] flex items-center justify-center mx-auto mb-4 shadow-xs">
              <KeyRound size={26} />
            </div>
            <h4 className="text-xl font-heading text-black uppercase mb-1.5">
              Official Member Access
            </h4>
            <p className="text-xs text-[#6F6864] mb-6 leading-relaxed">
              Only verified Philo staff and official salon members can publish photos & videos to the gallery. Enter your staff key to proceed.
            </p>

            <form onSubmit={handleAuthSubmit} className="space-y-4 text-left">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-black block mb-1 font-heading">
                  Official Member Name / Stylist
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Senior Stylist, Philoman Lepcha, Studio Team"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#D5CEC8] rounded-xl text-xs text-black focus:border-[#83453B] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-black block mb-1 font-heading">
                  Branch Location
                </label>
                <select
                  value={memberBranch}
                  onChange={(e) => setMemberBranch(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#D5CEC8] rounded-xl text-xs text-black focus:border-[#83453B] outline-none bg-white cursor-pointer"
                >
                  <option value="Lake Town">Lake Town Branch</option>
                  <option value="H.B. Town">H.B. Town Branch (Sodepur)</option>
                  <option value="Parthapur">Parthapur Branch (Sodepur)</option>
                  <option value="Head Studio">Head Studio Management</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-black block mb-1 font-heading">
                  Official Member Passkey
                </label>
                <input
                  type="password"
                  required
                  placeholder="Enter Official Passkey"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#D5CEC8] rounded-xl text-xs text-black focus:border-[#83453B] outline-none font-mono"
                  autoFocus
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="rememberStaff"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-[#D5CEC8] text-[#83453B] focus:ring-[#83453B] cursor-pointer"
                />
                <label htmlFor="rememberStaff" className="text-[11.5px] text-[#6F6864] cursor-pointer">
                  Remember on this salon device
                </label>
              </div>

              {pinError && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-600 rounded-lg text-xs font-medium">
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                className="w-full bg-[#83453B] hover:bg-[#723A31] text-white py-3 rounded-xl text-xs font-semibold tracking-[0.18em] uppercase transition-colors cursor-pointer shadow-md mt-2"
              >
                VERIFY & UNLOCK UPLOADS
              </button>
            </form>
          </div>
        ) : (
          <div>
            {/* Verified Member Status Bar */}
            <div className="bg-[#FAF7F5] border-b border-[#ECE4DF] px-5 py-2.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-emerald-800 font-medium">
                <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
                <span>
                  Verified: <strong>{memberName}</strong> ({memberBranch})
                </span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-[11px] text-[#83453B] hover:underline font-semibold cursor-pointer"
              >
                Sign Out
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-[#ECE4DF] bg-white px-4 pt-2 overflow-x-auto text-[11px] sm:text-[12px] font-semibold tracking-[0.16em] uppercase">
              <button
                type="button"
                onClick={() => setActiveTab('photo')}
                className={`flex items-center gap-2 py-3 px-4 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'photo'
                    ? 'border-[#83453B] text-[#83453B]'
                    : 'border-transparent text-[#6F6864] hover:text-black'
                }`}
              >
                <ImageIcon size={15} />
                <span>+ Upload Photo</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('video')}
                className={`flex items-center gap-2 py-3 px-4 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'video'
                    ? 'border-[#83453B] text-[#83453B]'
                    : 'border-transparent text-[#6F6864] hover:text-black'
                }`}
              >
                <Video size={15} />
                <span>+ Upload Video</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('manage')}
                className={`flex items-center gap-2 py-3 px-4 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'manage'
                    ? 'border-[#83453B] text-[#83453B]'
                    : 'border-transparent text-[#6F6864] hover:text-black'
                }`}
              >
                <Film size={15} />
                <span>Manage Uploads ({customItems.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('instructions')}
                className={`flex items-center gap-2 py-3 px-4 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'instructions'
                    ? 'border-[#83453B] text-[#83453B]'
                    : 'border-transparent text-[#6F6864] hover:text-black'
                }`}
              >
                <AlertCircle size={15} />
                <span>Guide</span>
              </button>
            </div>

            {/* TAB CONTENTS */}
            <div className="p-5 sm:p-7 max-h-[70vh] overflow-y-auto">
              {/* SUCCESS BANNER */}
              {successMessage && (
                <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
                  <Check size={16} className="text-emerald-600" />
                  <span className="font-medium">{successMessage}</span>
                </div>
              )}

              {/* UPLOAD PHOTO & VIDEO FORM */}
              {(activeTab === 'photo' || activeTab === 'video') && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Mode: File upload vs URL */}
                  <div className="flex items-center justify-between pb-1">
                    <label className="text-[11px] font-bold tracking-[0.16em] uppercase text-black font-heading">
                      {activeTab === 'photo' ? 'Photo Source' : 'Video Source'}
                    </label>
                    <div className="flex items-center bg-[#F2EDE8] p-0.5 rounded-lg text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => {
                          setSourceMode('file');
                          setPreviewUrl(null);
                        }}
                        className={`px-3 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                          sourceMode === 'file' ? 'bg-white text-black shadow-xs' : 'text-[#6F6864]'
                        }`}
                      >
                        From Phone/PC
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSourceMode('url');
                          setPreviewUrl(null);
                        }}
                        className={`px-3 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                          sourceMode === 'url' ? 'bg-white text-black shadow-xs' : 'text-[#6F6864]'
                        }`}
                      >
                        Online Link / Cloudinary
                      </button>
                    </div>
                  </div>

                  {/* File Upload Zone */}
                  {sourceMode === 'file' ? (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-[#D5CEC8] hover:border-[#83453B] rounded-2xl p-6 text-center cursor-pointer bg-[#FAF7F5] transition-all hover:bg-[#F5EFEA] group"
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={activeTab === 'photo' ? 'image/*' : 'video/mp4,video/webm,video/quicktime'}
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      <div className="w-12 h-12 rounded-full bg-white shadow-xs text-[#83453B] flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
                        {activeTab === 'photo' ? <Upload size={20} /> : <Video size={20} />}
                      </div>
                      <p className="text-xs font-semibold text-black uppercase tracking-wider mb-1">
                        Click to select {activeTab === 'photo' ? 'a photo' : 'a video clip'} from your device
                      </p>
                      <p className="text-[11px] text-[#7A726E]">
                        {activeTab === 'photo'
                          ? 'Supports JPG, PNG, WEBP (auto-compressed for fast loading)'
                          : 'Supports MP4, WebM, MOV clips'}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="url"
                        placeholder={
                          activeTab === 'photo'
                            ? 'https://res.cloudinary.com/... or https://... image URL'
                            : 'https://res.cloudinary.com/... or direct video .mp4 link'
                        }
                        value={externalUrl}
                        onChange={(e) => {
                          setExternalUrl(e.target.value);
                          setPreviewUrl(e.target.value);
                        }}
                        className="w-full border border-[#D5CEC8] rounded-xl px-3.5 py-2.5 text-xs text-black focus:border-[#83453B] outline-none"
                      />
                      <p className="text-[10.5px] text-[#7A726E] mt-1">
                        Paste any Cloudinary, ImgBB, or direct public media link.
                      </p>
                    </div>
                  )}

                  {/* Live Preview */}
                  {previewUrl && (
                    <div className="relative rounded-xl overflow-hidden border border-[#ECE4DF] bg-black max-h-56 flex items-center justify-center">
                      {activeTab === 'photo' ? (
                        <img
                          src={previewUrl}
                          alt="Preview"
                          className="w-full h-52 object-cover object-center"
                        />
                      ) : (
                        <video
                          src={previewUrl}
                          controls
                          className="w-full max-h-52 object-contain bg-black"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewUrl(null);
                          setExternalUrl('');
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="absolute top-2 right-2 bg-black/70 hover:bg-black text-white p-1 rounded-full cursor-pointer"
                        title="Remove preview"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Title Input */}
                  <div>
                    <label className="text-[10.5px] font-bold tracking-[0.14em] uppercase text-black block mb-1 font-heading">
                      Title / Look Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={activeTab === 'photo' ? 'e.g. Honey Caramel Balayage Curls' : 'e.g. Behind the Chair Transformation Reel'}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full border border-[#D5CEC8] rounded-xl px-3.5 py-2.5 text-xs text-black focus:border-[#83453B] outline-none"
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label className="text-[10.5px] font-bold tracking-[0.14em] uppercase text-black block mb-1 font-heading">
                      Description / Styling Notes (Optional)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Brief details about the look, styling technique, or products used..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full border border-[#D5CEC8] rounded-xl px-3.5 py-2 text-xs text-black focus:border-[#83453B] outline-none resize-none"
                    />
                  </div>

                  {/* Tag / Badge */}
                  <div>
                    <label className="text-[10.5px] font-bold tracking-[0.14em] uppercase text-black block mb-1 font-heading">
                      Badge Label (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder={`e.g. ${memberBranch} Special, Makeover, Balayage`}
                      value={tag}
                      onChange={(e) => setTag(e.target.value)}
                      className="w-full border border-[#D5CEC8] rounded-xl px-3.5 py-2 text-xs text-black focus:border-[#83453B] outline-none"
                    />
                  </div>

                  {/* Submit Button */}
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={isProcessing}
                      className="w-full bg-[#83453B] hover:bg-[#723A31] text-white py-3.5 rounded-xl text-xs font-semibold tracking-[0.2em] uppercase transition-all duration-200 shadow-md cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isProcessing ? (
                        <span>PROCESSING MEDIA...</span>
                      ) : (
                        <>
                          <Plus size={16} />
                          <span>PUBLISH AS OFFICIAL MEMBER</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* MANAGE UPLOADS TAB */}
              {activeTab === 'manage' && (
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <p className="text-xs text-[#6F6864]">
                      Total Studio Uploads: <span className="font-bold text-black">{customItems.length}</span>
                    </p>
                    <button
                      type="button"
                      onClick={copyExportJSON}
                      className="inline-flex items-center gap-1.5 text-xs text-[#83453B] hover:underline font-semibold cursor-pointer"
                    >
                      <Copy size={13} />
                      <span>{copiedCode ? 'Copied JSON!' : 'Export All JSON'}</span>
                    </button>
                  </div>

                  {customItems.length === 0 ? (
                    <div className="py-12 text-center text-[#7A726E] bg-[#FAF7F5] rounded-2xl border border-dashed border-[#D5CEC8]">
                      <Film size={32} className="mx-auto mb-2 opacity-50" />
                      <p className="text-xs font-medium uppercase tracking-wider">
                        No custom uploads in gallery
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('photo')}
                        className="mt-3 text-xs text-[#83453B] font-semibold hover:underline cursor-pointer"
                      >
                        + Upload your first photo or video
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {customItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#ECE4DF] bg-white hover:border-[#83453B]/50 transition-colors"
                        >
                          {/* Thumbnail */}
                          <div className="w-16 h-16 rounded-lg overflow-hidden bg-neutral-900 shrink-0 relative">
                            {item.type === 'video' ? (
                              <div className="w-full h-full flex items-center justify-center bg-[#250C08] text-[#E2B6A3]">
                                <Video size={20} />
                              </div>
                            ) : (
                              <img
                                src={item.mediaUrl}
                                alt={item.title}
                                className="w-full h-full object-cover"
                              />
                            )}
                            <span className="absolute bottom-1 right-1 bg-black/80 text-[8px] text-white px-1 rounded uppercase font-bold">
                              {item.type}
                            </span>
                          </div>

                          {/* Details */}
                          <div className="flex-1 min-w-0">
                            <h5 className="text-xs font-heading font-bold text-black truncate">
                              {item.title}
                            </h5>
                            <span className="text-[10px] text-[#7A726E] block mt-0.5">
                              {item.author ? `By ${item.author} · ` : ''}{item.tag || item.type.toUpperCase()} · {item.uploadedAt}
                            </span>
                          </div>

                          {/* Delete Action with In-App Confirmation (No blocked popups) */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {confirmDeleteId === item.id ? (
                              <div className="flex items-center gap-1.5 animate-in fade-in">
                                <button
                                  type="button"
                                  onClick={() => executeDelete(item.id)}
                                  className="text-[11px] bg-red-600 hover:bg-red-700 text-white font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer shadow-xs"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-[11px] text-gray-500 hover:text-black bg-gray-100 hover:bg-gray-200 px-2 py-1.5 rounded-lg transition-colors cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="inline-flex items-center gap-1 text-red-500 hover:text-white hover:bg-red-600 bg-red-50 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                                title="Delete from Gallery"
                              >
                                <Trash2 size={14} />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* INSTRUCTIONS TAB */}
              {activeTab === 'instructions' && (
                <div className="space-y-5 text-xs text-[#4E4845] leading-relaxed">
                  <div className="p-4 bg-[#FAF7F5] rounded-2xl border border-[#ECE4DF]">
                    <h4 className="font-heading font-bold text-sm text-black uppercase mb-1 flex items-center gap-2">
                      <ShieldCheck size={16} className="text-[#83453B]" />
                      Official Member Instructions
                    </h4>
                    <p className="text-[11.5px] text-[#6F6864]">
                      How official salon members manage the gallery:
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="border-l-2 border-[#83453B] pl-3">
                      <h5 className="font-bold text-black uppercase tracking-wider text-[11px]">
                        1. Official Passkey
                      </h5>
                      <p className="text-[11.5px] mt-0.5">
                        Only authorized staff members with the official passkey can unlock this upload panel. Normal site visitors cannot upload or modify anything.
                      </p>
                    </div>

                    <div className="border-l-2 border-[#83453B] pl-3">
                      <h5 className="font-bold text-black uppercase tracking-wider text-[11px]">
                        2. Attribution by Branch & Stylist
                      </h5>
                      <p className="text-[11.5px] mt-0.5">
                        Each upload is tagged with your member name and branch (Lake Town, H.B. Town, or Parthapur) so clients can see who created each style.
                      </p>
                    </div>

                    <div className="border-l-2 border-[#83453B] pl-3">
                      <h5 className="font-bold text-black uppercase tracking-wider text-[11px]">
                        3. Sharing Device Safety
                      </h5>
                      <p className="text-[11.5px] mt-0.5">
                        When using salon tablets or front desk computers, click <strong>Sign Out</strong> anytime to lock the upload portal again.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
