-- v0.7: 아틀라스의 역할 이름을 '인사팀 · 비용 관리'로 (기존 회사 포함)
UPDATE manager_bots SET title = '인사팀 · 비용 관리',
       mission = 'AI 사용 비용이 새지 않게 팀장의 출퇴근과 사용 한도를 관리하고, 조직 설계와 임시 계약직 채용을 맡는다.'
 WHERE is_system AND title = '인사·인프라 총괄';
