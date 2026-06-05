"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { signInAnonymously, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { collection, doc, setDoc, onSnapshot } from 'firebase/firestore';
import { 
  Home, PlusCircle, Search, User, ChevronLeft, Image as ImageIcon, 
  MapPin, Send, Users, Trash2, Share2, Clock
} from 'lucide-react';
import { auth, db, customAppId } from '@/lib/firebase';

const generateId = () => crypto.randomUUID();
const generateInviteCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();

const compressImage = (file: File): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
        } else {
          if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      if (event.target?.result) img.src = event.target.result as string;
    };
    reader.readAsDataURL(file);
  });
};

export default function MemoryVault() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);

  const [users, setUsers] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [groupMembers, setGroupMembers] = useState<any[]>([]);
  const [memories, setMemories] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);

  const [currentProfile, setCurrentProfile] = useState<any>(null);
  const [currentGroupId, setCurrentGroupId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('timeline');
  const [view, setView] = useState('auth');
  const [selectedMemoryId, setSelectedMemoryId] = useState<string | null>(null);
  const [loadingMsg, setLoadingMsg] = useState('');

  useEffect(() => {
    const initAuth = async () => {
      try {
        await signInAnonymously(auth);
      } catch (err) {
        console.error("Auth initialization failed:", err);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthInitialized(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    const collections = ['users', 'groups', 'groupMembers', 'memories', 'comments'];
    const unsubscribers: (() => void)[] = [];

    collections.forEach(colName => {
      const colRef = collection(db, 'artifacts', customAppId, 'public', 'data', colName);
      const unsub = onSnapshot(
        colRef,
        (snapshot) => {
          const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
          switch(colName) {
            case 'users': setUsers(data); break;
            case 'groups': setGroups(data); break;
            case 'groupMembers': setGroupMembers(data); break;
            case 'memories': setMemories(data); break;
            case 'comments': setComments(data); break;
          }
        },
        (error) => console.error(`Snapshot error on ${colName}:`, error)
      );
      unsubscribers.push(unsub);
    });

    return () => unsubscribers.forEach(unsub => unsub());
  }, [user]);

  useEffect(() => {
    if (!authInitialized || !user) return;

    const profile = users.find(u => u.uid === user.uid);
    setCurrentProfile(profile || null);

    if (!profile) {
      setView('auth');
    } else if (!currentGroupId) {
      setView('group-select');
    } else if (view === 'auth' || view === 'group-select') {
      setView('main');
    }
  }, [authInitialized, user, users, currentGroupId, view]);

  const saveProfile = async (name: string) => {
    if (!user || !name.trim()) return;
    setLoadingMsg("Creating profile...");
    const profileData = { uid: user.uid, name: name.trim(), joinedAt: Date.now() };
    await setDoc(doc(db, 'artifacts', customAppId, 'public', 'data', 'users', user.uid), profileData);
    setLoadingMsg("");
  };

  const createGroup = async (name: string, description: string) => {
    if (!user) return;
    setLoadingMsg("Creating group...");
    const groupId = generateId();
    const groupData = {
      id: groupId, name, description, inviteCode: generateInviteCode(),
      createdBy: user.uid, createdAt: Date.now()
    };
    
    await setDoc(doc(db, 'artifacts', customAppId, 'public', 'data', 'groups', groupId), groupData);
    await setDoc(doc(db, 'artifacts', customAppId, 'public', 'data', 'groupMembers', generateId()), {
      groupId, userId: user.uid, joinedAt: Date.now()
    });
    
    setCurrentGroupId(groupId);
    setView('main');
    setLoadingMsg("");
  };

  const joinGroup = async (code: string) => {
    if (!user) return;
    const targetGroup = groups.find(g => g.inviteCode === code.toUpperCase());
    if (!targetGroup) return alert("Invalid invite code");

    const alreadyMember = groupMembers.find(m => m.groupId === targetGroup.id && m.userId === user.uid);
    if (!alreadyMember) {
      setLoadingMsg("Joining group...");
      await setDoc(doc(db, 'artifacts', customAppId, 'public', 'data', 'groupMembers', generateId()), {
        groupId: targetGroup.id, userId: user.uid, joinedAt: Date.now()
      });
      setLoadingMsg("");
    }
    setCurrentGroupId(targetGroup.id);
    setView('main');
  };

  const createMemory = async (memoryData: any) => {
    if (!user || !currentGroupId) return;
    setLoadingMsg("Preserving memory...");
    const memoryId = generateId();
    const newMemory = {
      id: memoryId, groupId: currentGroupId, authorId: user.uid,
      timestamp: Date.now(), ...memoryData
    };
    await setDoc(doc(db, 'artifacts', customAppId, 'public', 'data', 'memories', memoryId), newMemory);
    setActiveTab('timeline');
    setLoadingMsg("");
  };

  const postComment = async (memoryId: string, text: string) => {
    if (!user || !text.trim()) return;
    const commentId = generateId();
    await setDoc(doc(db, 'artifacts', customAppId, 'public', 'data', 'comments', commentId), {
      id: commentId, memoryId, authorId: user.uid, text, timestamp: Date.now()
    });
  };

  const activeGroup = useMemo(() => groups.find(g => g.id === currentGroupId), [groups, currentGroupId]);
  
  const groupMemories = useMemo(() => {
    if (!currentGroupId) return [];
    return memories
      .filter(m => m.groupId === currentGroupId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || b.timestamp - a.timestamp);
  }, [memories, currentGroupId]);

  const getUserGroups = useMemo(() => {
    if (!user) return [];
    const joinedGroupIds = groupMembers.filter(m => m.userId === user.uid).map(m => m.groupId);
    return groups.filter(g => joinedGroupIds.includes(g.id));
  }, [groups, groupMembers, user]);

  if (!authInitialized) {
    return <div className="h-screen w-full flex items-center justify-center bg-gray-50"><div className="animate-pulse text-[#0A3D91] font-medium tracking-wide">Initializing Vault...</div></div>;
  }

  return (
    <div className="max-w-md mx-auto h-screen relative bg-gray-50 flex flex-col font-sans overflow-hidden shadow-2xl sm:border-x border-gray-200">
      {loadingMsg && (
        <div className="absolute inset-0 z-50 bg-white/80 backdrop-blur-sm flex items-center justify-center">
          <div className="bg-white px-6 py-4 rounded-2xl shadow-lg border border-gray-100 flex flex-col items-center">
            <div className="w-8 h-8 border-4 border-[#0A3D91] border-t-transparent rounded-full animate-spin mb-3"></div>
            <p className="text-sm font-medium text-gray-700">{loadingMsg}</p>
          </div>
        </div>
      )}

      {view === 'auth' && <AuthView onSave={saveProfile} />}
      {view === 'group-select' && <GroupSelectView groups={getUserGroups} onCreate={createGroup} onJoin={joinGroup} onSelect={(id: string) => { setCurrentGroupId(id); setView('main'); }} />}
      {view === 'main' && (
        <>
          <Header activeGroup={activeGroup} onBack={() => { setCurrentGroupId(null); setView('group-select'); }} />
          <main className="flex-1 overflow-y-auto pb-20 scrollbar-hide">
            {activeTab === 'timeline' && <TimelineView memories={groupMemories} users={users} onSelect={(id: string) => { setSelectedMemoryId(id); setView('memory-detail'); }} />}
            {activeTab === 'create' && <CreateMemoryView onSubmit={createMemory} />}
            {activeTab === 'search' && <SearchView memories={groupMemories} users={users} onSelect={(id: string) => { setSelectedMemoryId(id); setView('memory-detail'); }} />}
            {activeTab === 'profile' && <ProfileView profile={currentProfile} activeGroup={activeGroup} onSwitchGroup={() => { setCurrentGroupId(null); setView('group-select'); }} />}
          </main>
          <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />
        </>
      )}
      {view === 'memory-detail' && (
        <MemoryDetailView 
          memoryId={selectedMemoryId} memories={memories} users={users} comments={comments} 
          onBack={() => setView('main')} onPostComment={postComment} currentUser={user}
        />
      )}
    </div>
  );
}

function AuthView({ onSave }: { onSave: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <div className="flex-1 flex flex-col justify-center px-8 bg-white">
      <div className="w-16 h-16 bg-[#0A3D91] rounded-2xl flex items-center justify-center mb-6 shadow-md shadow-blue-900/20">
        <Clock className="w-8 h-8 text-white" />
      </div>
      <h1 className="text-3xl font-bold text-gray-900 mb-2 tracking-tight">MemoryVault</h1>
      <p className="text-gray-500 mb-8 leading-relaxed">A private archive for your shared history. Preserve the moments that matter.</p>
      
      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Your Identity</label>
      <input 
        type="text" placeholder="Full Name" 
        className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-6 focus:outline-none focus:ring-2 focus:ring-[#0A3D91] focus:border-transparent transition-all"
        value={name} onChange={e => setName(e.target.value)}
      />
      <button 
        onClick={() => onSave(name)}
        className="w-full bg-[#0A3D91] text-white font-medium py-3.5 rounded-xl shadow-lg shadow-blue-900/20 active:scale-[0.98] transition-all"
      >
        Enter the Vault
      </button>
    </div>
  );
}

function GroupSelectView({ groups, onCreate, onJoin, onSelect }: any) {
  const [mode, setMode] = useState('list');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  return (
    <div className="flex-1 flex flex-col px-6 py-12 bg-gray-50 overflow-y-auto">
      <h2 className="text-2xl font-bold text-gray-900 tracking-tight mb-8">Your Vaults</h2>
      {mode === 'list' && (
        <div className="space-y-4">
          {groups.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center border border-gray-100 shadow-sm">
              <div className="w-12 h-12 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <Users className="w-6 h-6 text-[#0A3D91]" />
              </div>
              <p className="text-gray-500 text-sm">You haven't joined any vaults yet.</p>
            </div>
          ) : (
            groups.map((g: any) => (
              <button 
                key={g.id} onClick={() => onSelect(g.id)}
                className="w-full bg-white p-5 rounded-2xl text-left border border-gray-100 shadow-sm hover:border-[#0A3D91]/30 active:scale-[0.99] transition-all flex items-center justify-between group"
              >
                <div>
                  <h3 className="font-semibold text-gray-900 mb-1">{g.name}</h3>
                  <p className="text-xs text-gray-500 line-clamp-1">{g.description}</p>
                </div>
                <ChevronLeft className="w-5 h-5 text-gray-300 rotate-180 group-hover:text-[#0A3D91] transition-colors" />
              </button>
            ))
          )}
          <div className="pt-6 grid grid-cols-2 gap-3">
            <button onClick={() => setMode('create')} className="bg-white border border-gray-200 text-[#0A3D91] font-medium py-3 rounded-xl shadow-sm text-sm">Create New</button>
            <button onClick={() => setMode('join')} className="bg-white border border-gray-200 text-gray-700 font-medium py-3 rounded-xl shadow-sm text-sm">Join via Code</button>
          </div>
        </div>
      )}
      {mode === 'create' && (
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <h3 className="font-bold text-gray-900 mb-4">Create a Vault</h3>
          <input type="text" placeholder="Vault Name" className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#0A3D91]" value={newGroupName} onChange={e => setNewGroupName(e.target.value)} />
          <textarea placeholder="Description (Optional)" className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-6 text-sm focus:outline-none focus:ring-1 focus:ring-[#0A3D91] resize-none h-24" value={newGroupDesc} onChange={e => setNewGroupDesc(e.target.value)} />
          <div className="flex space-x-3">
            <button onClick={() => setMode('list')} className="flex-1 py-3 text-sm text-gray-500 font-medium">Cancel</button>
            <button onClick={() => onCreate(newGroupName, newGroupDesc)} className="flex-1 bg-[#0A3D91] text-white py-3 rounded-xl text-sm font-medium">Create</button>
          </div>
        </div>
      )}
      {mode === 'join' && (
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <h3 className="font-bold text-gray-900 mb-4">Join a Vault</h3>
          <input type="text" placeholder="6-Character Invite Code" className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-6 text-sm focus:outline-none focus:ring-1 focus:ring-[#0A3D91] uppercase tracking-widest text-center" value={inviteCode} onChange={e => setInviteCode(e.target.value)} maxLength={6} />
          <div className="flex space-x-3">
            <button onClick={() => setMode('list')} className="flex-1 py-3 text-sm text-gray-500 font-medium">Cancel</button>
            <button onClick={() => onJoin(inviteCode)} className="flex-1 bg-[#0A3D91] text-white py-3 rounded-xl text-sm font-medium">Join</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Header({ activeGroup, onBack }: any) {
  if (!activeGroup) return null;
  return (
    <header className="bg-white/80 backdrop-blur-md border-b border-gray-100 pt-12 pb-4 px-6 flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center space-x-3">
        <button onClick={onBack} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 transition-colors">
           <ChevronLeft className="w-5 h-5 text-gray-700" />
        </button>
        <div>
          <h1 className="font-bold text-gray-900 text-lg leading-tight tracking-tight">{activeGroup.name}</h1>
          <p className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">Vault Active</p>
        </div>
      </div>
      <div className="text-xs font-mono bg-blue-50 text-[#0A3D91] px-2 py-1 rounded border border-blue-100 cursor-pointer" onClick={() => { navigator.clipboard.writeText(activeGroup.inviteCode); alert("Code Copied!"); }}>
        {activeGroup.inviteCode}
      </div>
    </header>
  );
}

function TimelineView({ memories, users, onSelect }: any) {
  if (memories.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-8 py-20">
        <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mb-4">
           <ImageIcon className="w-8 h-8 text-[#0A3D91] opacity-50" />
        </div>
        <h3 className="text-lg font-medium text-gray-900 mb-2">The Vault is Empty</h3>
        <p className="text-sm text-gray-500">Be the first to preserve a memory in this group's timeline.</p>
      </div>
    );
  }

  return (
    <div className="px-5 py-6 space-y-6">
      <div className="absolute left-9 top-0 bottom-0 w-0.5 bg-gray-200/50 -z-10"></div>
      {memories.map((memory: any) => {
        const author = users.find((u: any) => u.uid === memory.authorId);
        return (
          <div key={memory.id} className="relative pl-10" onClick={() => onSelect(memory.id)}>
             <div className="absolute left-[-1.125rem] top-6 w-4 h-4 rounded-full bg-white border-4 border-[#0A3D91] shadow-sm"></div>
             <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden active:scale-[0.98] transition-transform cursor-pointer">
                {memory.images && memory.images[0] && (
                  <div className="w-full h-48 bg-gray-100 relative">
                     <img src={memory.images[0]} alt="Memory Cover" className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="p-5">
                   <div className="flex justify-between items-start mb-2">
                     <h3 className="font-bold text-gray-900 text-lg leading-tight tracking-tight">{memory.title}</h3>
                     <span className="text-xs font-medium text-gray-400 bg-gray-50 px-2 py-1 rounded-md">{new Date(memory.date).toLocaleDateString(undefined, {month: 'short', year: 'numeric'})}</span>
                   </div>
                   <p className="text-sm text-gray-600 line-clamp-2 mb-4 leading-relaxed">{memory.story}</p>
                   <div className="flex items-center justify-between border-t border-gray-50 pt-3">
                      <div className="flex items-center space-x-2">
                        <div className="w-5 h-5 bg-blue-100 rounded-full flex items-center justify-center text-[9px] font-bold text-[#0A3D91]">
                          {author?.name?.charAt(0) || '?'}
                        </div>
                        <span className="text-xs text-gray-500 font-medium">{author?.name || 'Unknown'}</span>
                      </div>
                      {memory.location && (
                        <div className="flex items-center text-xs text-gray-400">
                           <MapPin className="w-3 h-3 mr-1" /> {memory.location}
                        </div>
                      )}
                   </div>
                </div>
             </div>
          </div>
        );
      })}
    </div>
  );
}

function CreateMemoryView({ onSubmit }: any) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [story, setStory] = useState('');
  const [location, setLocation] = useState('');
  const [images, setImages] = useState<string[]>([]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    const processed = await Promise.all(files.slice(0, 3).map(compressImage));
    setImages(prev => [...prev, ...processed].slice(0, 3));
  };

  const handleSubmit = () => {
    if (!title.trim() || !story.trim() || !date) return;
    onSubmit({ title, date, story, location, images });
  };

  return (
    <div className="px-6 py-8 bg-white min-h-full">
      <h2 className="text-2xl font-bold text-gray-900 mb-6 tracking-tight">Preserve Memory</h2>
      <div className="space-y-5">
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Title</label>
          <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Summer Road Trip" className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-1 focus:ring-[#0A3D91] outline-none" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Date</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-1 focus:ring-[#0A3D91] outline-none text-gray-700" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Location</label>
            <input type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder="Optional" className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-1 focus:ring-[#0A3D91] outline-none" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">The Story</label>
          <textarea value={story} onChange={e => setStory(e.target.value)} placeholder="What happened?" className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-1 focus:ring-[#0A3D91] outline-none min-h-[120px] resize-none leading-relaxed" />
        </div>
        <div>
           <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Photos (Max 3)</label>
           <div className="flex space-x-3 overflow-x-auto pb-2">
             {images.map((img, idx) => (
                <div key={idx} className="w-20 h-20 shrink-0 rounded-xl overflow-hidden relative border border-gray-200">
                  <img src={img} alt="upload preview" className="w-full h-full object-cover" />
                  <button onClick={() => setImages(images.filter((_, i) => i !== idx))} className="absolute top-1 right-1 bg-black/50 text-white rounded-full p-1"><Trash2 className="w-3 h-3" /></button>
                </div>
             ))}
             {images.length < 3 && (
                <label className="w-20 h-20 shrink-0 rounded-xl border-2 border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-400 hover:bg-gray-50 cursor-pointer transition-colors">
                  <PlusCircle className="w-6 h-6 mb-1" />
                  <span className="text-[10px] font-medium">Add</span>
                  <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                </label>
             )}
           </div>
        </div>
        <button 
          onClick={handleSubmit} disabled={!title.trim() || !story.trim()}
          className="w-full bg-[#0A3D91] text-white font-medium py-3.5 rounded-xl shadow-lg shadow-blue-900/20 active:scale-[0.98] transition-all disabled:opacity-50 disabled:shadow-none mt-4"
        >
          Add to Vault
        </button>
      </div>
    </div>
  );
}

function SearchView({ memories, users, onSelect }: any) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return memories.filter((m: any) => {
       const author = users.find((u: any) => u.uid === m.authorId)?.name?.toLowerCase() || '';
       return m.title.toLowerCase().includes(q) || m.story.toLowerCase().includes(q) || author.includes(q);
    });
  }, [query, memories, users]);

  return (
    <div className="px-6 py-8">
      <div className="relative mb-8">
        <Search className="absolute left-4 top-3.5 w-5 h-5 text-gray-400" />
        <input 
          type="text" value={query} onChange={e => setQuery(e.target.value)}
          placeholder="Search memories, authors..." 
          className="w-full bg-white border border-gray-200 rounded-2xl pl-12 pr-4 py-3.5 text-sm focus:ring-1 focus:ring-[#0A3D91] outline-none shadow-sm" 
        />
      </div>
      <div className="space-y-3">
        {query && results.length === 0 && <p className="text-center text-sm text-gray-500 py-10">No memories found for "{query}"</p>}
        {results.map((m: any) => (
           <div key={m.id} onClick={() => onSelect(m.id)} className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center space-x-4 cursor-pointer active:scale-[0.98] transition-transform">
              {m.images?.[0] ? (
                 <img src={m.images[0]} className="w-14 h-14 rounded-lg object-cover" alt="" />
              ) : (
                 <div className="w-14 h-14 rounded-lg bg-blue-50 flex items-center justify-center"><ImageIcon className="w-6 h-6 text-blue-200" /></div>
              )}
              <div className="flex-1 min-w-0">
                <h4 className="font-semibold text-gray-900 text-sm truncate">{m.title}</h4>
                <p className="text-xs text-gray-500 truncate">{m.story}</p>
              </div>
           </div>
        ))}
      </div>
    </div>
  );
}

function ProfileView({ profile, activeGroup, onSwitchGroup }: any) {
  if (!profile) return null;
  return (
    <div className="px-6 py-8 bg-gray-50 min-h-full">
       <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100 flex flex-col items-center mb-6">
         <div className="w-20 h-20 bg-gradient-to-br from-[#0A3D91] to-blue-600 rounded-full flex items-center justify-center text-white text-3xl font-bold mb-4 shadow-lg">
            {profile.name.charAt(0)}
         </div>
         <h2 className="text-xl font-bold text-gray-900">{profile.name}</h2>
         <p className="text-xs text-gray-400 mt-1">Archivist since {new Date(profile.joinedAt).getFullYear()}</p>
       </div>
       <div className="space-y-3">
          <button onClick={onSwitchGroup} className="w-full bg-white p-4 rounded-xl border border-gray-100 flex items-center justify-between text-sm font-medium text-gray-700 active:bg-gray-50">
            <span className="flex items-center"><Users className="w-4 h-4 mr-3 text-[#0A3D91]" /> Switch Vault</span>
            <ChevronLeft className="w-4 h-4 rotate-180 text-gray-400" />
          </button>
          <div className="bg-white p-4 rounded-xl border border-gray-100 flex items-center justify-between text-sm font-medium text-gray-700">
            <span className="flex items-center"><Share2 className="w-4 h-4 mr-3 text-[#0A3D91]" /> Invite Code</span>
            <span className="font-mono text-[#0A3D91] bg-blue-50 px-2 py-1 rounded">{activeGroup?.inviteCode}</span>
          </div>
       </div>
    </div>
  );
}

function MemoryDetailView({ memoryId, memories, users, comments, onBack, onPostComment, currentUser }: any) {
  const memory = memories.find((m: any) => m.id === memoryId);
  const [newComment, setNewComment] = useState('');
  if (!memory) return null;

  const author = users.find((u: any) => u.uid === memory.authorId);
  const memoryComments = comments.filter((c: any) => c.memoryId === memoryId).sort((a: any, b: any) => a.timestamp - b.timestamp);

  const handleComment = () => {
    if (!newComment.trim()) return;
    onPostComment(memoryId, newComment);
    setNewComment('');
  };

  return (
    <div className="absolute inset-0 z-50 bg-white flex flex-col overflow-hidden">
      <header className="absolute top-0 left-0 right-0 bg-gradient-to-b from-black/60 to-transparent p-6 flex items-center z-10 pt-12">
        <button onClick={onBack} className="w-10 h-10 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-white/30 transition">
          <ChevronLeft className="w-6 h-6" />
        </button>
      </header>
      <div className="flex-1 overflow-y-auto pb-24 scrollbar-hide">
        <div className="relative w-full h-[60vh] bg-gray-900">
           {memory.images?.[0] ? (
             <img src={memory.images[0]} alt="Memory" className="w-full h-full object-cover opacity-90" />
           ) : (
             <div className="w-full h-full flex items-center justify-center"><ImageIcon className="w-16 h-16 text-gray-700" /></div>
           )}
           <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/90 via-black/50 to-transparent pt-20">
              <span className="text-xs font-semibold text-white/80 uppercase tracking-widest mb-2 block">{new Date(memory.date).toLocaleDateString(undefined, {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'})}</span>
              <h1 className="text-3xl font-bold text-white tracking-tight mb-2 leading-tight">{memory.title}</h1>
              <div className="flex items-center text-white/70 text-sm">
                <span className="font-medium text-white">{author?.name}</span>
                {memory.location && <><span className="mx-2">•</span><MapPin className="w-3 h-3 mr-1 inline" /> {memory.location}</>}
              </div>
           </div>
        </div>
        <div className="p-6 bg-white">
           <p className="text-gray-800 leading-relaxed text-base whitespace-pre-wrap font-serif tracking-wide">{memory.story}</p>
           {memory.images?.length > 1 && (
             <div className="mt-8 grid grid-cols-2 gap-3">
               {memory.images.slice(1).map((img: string, idx: number) => (
                  <img key={idx} src={img} className="w-full h-40 object-cover rounded-2xl shadow-sm border border-gray-100" alt="Additional memory view" />
               ))}
             </div>
           )}
        </div>
        <div className="p-6 bg-gray-50 border-t border-gray-100 min-h-[300px]">
           <h3 className="font-bold text-gray-900 mb-6 flex items-center text-sm uppercase tracking-wider">Comments <span className="ml-2 bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full text-xs">{memoryComments.length}</span></h3>
           <div className="space-y-5 mb-6">
             {memoryComments.map((c: any) => {
               const cAuthor = users.find((u: any) => u.uid === c.authorId);
               const isMe = currentUser?.uid === c.authorId;
               return (
                 <div key={c.id} className="flex space-x-3">
                   <div className="w-8 h-8 rounded-full bg-blue-100 flex-shrink-0 flex items-center justify-center text-[10px] font-bold text-[#0A3D91] mt-1">
                     {cAuthor?.name?.charAt(0) || '?'}
                   </div>
                   <div className={`flex-1 bg-white p-3 rounded-2xl rounded-tl-none border border-gray-100 shadow-sm ${isMe ? 'bg-blue-50/30 border-blue-100' : ''}`}>
                     <div className="flex justify-between items-baseline mb-1">
                       <span className="text-xs font-bold text-gray-900">{cAuthor?.name || 'Unknown'}</span>
                       <span className="text-[10px] text-gray-400">{new Date(c.timestamp).toLocaleDateString()}</span>
                     </div>
                     <p className="text-sm text-gray-700 leading-relaxed">{c.text}</p>
                   </div>
                 </div>
               );
             })}
           </div>
        </div>
      </div>
      <div className="absolute bottom-0 left-0 right-0 p-4 bg-white border-t border-gray-100 flex items-center space-x-3 pb-8">
         <input 
           type="text" value={newComment} onChange={e => setNewComment(e.target.value)}
           onKeyPress={e => e.key === 'Enter' && handleComment()} placeholder="Add a comment..." 
           className="flex-1 bg-gray-50 border border-gray-200 rounded-full px-5 py-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#0A3D91]"
         />
         <button onClick={handleComment} disabled={!newComment.trim()} className="w-11 h-11 bg-[#0A3D91] rounded-full flex items-center justify-center text-white disabled:opacity-50 disabled:bg-gray-400 transition-colors">
            <Send className="w-4 h-4 ml-[-2px]" />
         </button>
      </div>
    </div>
  );
}

function BottomNav({ activeTab, setActiveTab }: any) {
  const navItems = [
    { id: 'timeline', icon: Home, label: 'Vault' },
    { id: 'search', icon: Search, label: 'Search' },
    { id: 'create', icon: PlusCircle, label: 'Add', primary: true },
    { id: 'profile', icon: User, label: 'Profile' },
  ];

  return (
    <nav className="absolute bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-6 py-4 pb-8 flex justify-between items-center z-20 shadow-[0_-4px_20px_rgba(0,0,0,0.02)]">
      {navItems.map(item => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        if (item.primary) {
          return (
            <button key={item.id} onClick={() => setActiveTab(item.id)} className="w-12 h-12 bg-[#0A3D91] rounded-full flex items-center justify-center text-white shadow-lg shadow-blue-900/30 transform -translate-y-4 active:scale-95 transition-transform">
              <Icon className="w-6 h-6" />
            </button>
          );
        }
        return (
          <button key={item.id} onClick={() => setActiveTab(item.id)} className={`flex flex-col items-center space-y-1 w-12 ${isActive ? 'text-[#0A3D91]' : 'text-gray-400 hover:text-gray-600'} transition-colors`}>
            <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5px]' : 'stroke-2'}`} />
            <span className="text-[9px] font-medium tracking-wide">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}