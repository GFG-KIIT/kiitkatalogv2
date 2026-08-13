import type { INotesSet } from '@/models/notes-set.model'

export const MOCK_NOTES_SETS: Record<string, any[]> = {
  's3-1': [
    {
      _id: 'ns1',
      subject_id: 's3-1',
      notes: ['n1', 'n2', 'n3'],
      display_name: 'Unit 1-3 Complete Notes',
      content_types: ['teacher-material', 'student-handwritten'],
      created_by: 'u1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      _id: 'ns2',
      subject_id: 's3-1',
      notes: ['n4', 'n5'],
      display_name: 'Unit 4-5 Advanced Topics',
      content_types: ['student-typed'],
      created_by: 'u2',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
  ],
  's3-5': [
    {
      _id: 'ns3',
      subject_id: 's3-5',
      notes: ['n8', 'n9'],
      display_name: 'DBMS Complete Materials',
      content_types: ['teacher-material', 'student-typed'],
      created_by: 'u3',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
  ]
}

export function getMockNotesSets(subjectId: string) {
  return MOCK_NOTES_SETS[subjectId] || []
}
