import React, { useState, useEffect } from 'react';
import { UserCheck, Award, CheckCircle2, CheckCheck, TrendingUp, Briefcase, Calendar, FileText } from 'lucide-react';
import { fetchMemberTimeline } from '../../services/enterpriseApi';

const iconMap = {
  UserCheck: <UserCheck className="w-5 h-5 text-[#493326]" />,
  Award: <Award className="w-5 h-5 text-[#B7791F]" />,
  CheckCircle2: <CheckCircle2 className="w-5 h-5 text-[#287A52]" />,
  CheckCheck: <CheckCheck className="w-5 h-5 text-[#79563F]" />,
  TrendingUp: <TrendingUp className="w-5 h-5 text-[#79563F]" />,
  Briefcase: <Briefcase className="w-5 h-5 text-[#52677A]" />,
  FileText: <FileText className="w-5 h-5 text-[#746C64]" />,
};

export default function MemberTimelineView({ memberId = 1 }) {
  const [timeline, setTimeline] = useState(null);

  useEffect(() => {
    fetchMemberTimeline(memberId).then(setTimeline);
  }, [memberId]);

  if (!timeline) return <div className="p-4 text-[#746C64]">Loading timeline...</div>;

  return (
    <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-6">
      <div className="border-b border-[#E8E1D8] pb-4 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-extrabold text-[#292521]">Member Lifecycle Timeline</h2>
          <p className="text-xs text-[#746C64] mt-0.5">
            Chronological history of {timeline.memberName} ({timeline.memberNo})
          </p>
        </div>
        <span className="px-3 py-1 bg-[#FAF7F1] border border-[#D7BE9D] text-[#493326] text-xs font-extrabold rounded-full">
          {timeline.eventsCount} Milestones
        </span>
      </div>

      {/* Vertical Interactive Timeline */}
      <div className="relative pl-6 space-y-8 before:absolute before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#E8E1D8]">
        {timeline.events?.map((evt, idx) => (
          <div key={idx} className="relative flex items-start gap-4 group">
            {/* Circle Node */}
            <div className="absolute -left-6 top-1 w-7 h-7 rounded-full bg-white border-2 border-[#79563F] flex items-center justify-center shadow-sm group-hover:scale-110 transition duration-200">
              {iconMap[evt.icon] || <Calendar className="w-3.5 h-3.5 text-[#493326]" />}
            </div>

            {/* Event Card */}
            <div className="flex-1 bg-[#FAF7F1] border border-[#E8E1D8] hover:border-[#D7BE9D] p-4 rounded-xl transition duration-150">
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-black uppercase text-[#493326] px-2 py-0.5 bg-[#F1ECE4] rounded">
                  {evt.year}
                </span>
                <span className="text-xs text-[#746C64] font-semibold">{evt.date}</span>
              </div>
              <h4 className="text-md font-bold text-[#292521]">{evt.title}</h4>
              <p className="text-xs text-[#746C64] mt-1 font-medium">{evt.description}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
