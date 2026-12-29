import type { ReactNode } from 'react';
import { Section } from './fields';

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
);

export function Notes() {
  return (
    <Section tint title="계산 기준">
      <div className="note prose">
        <p>
          <b>종합 추천에서 확실한 정도가 다릅니다.</b> 마력 주입은 공개 확률로 계산합니다. 재련은{' '}
          <Out href="https://loaup.com/refine-efficiency">로아업</Out>에 공개된 0→1단계 전투력 증가(무기·완갑 0.5%, 투구 0.157%)를 모든 단계에 적용한
          추정이고, 비용은 무기 17단계 이상만 12월 29일 시세로 들어 있습니다. 보석은 1부 전투력 분석값, 각인(단계당 0.64%)과 스킬 위력(표기 수치의 1.21배)은{' '}
          <Out href="https://github.com/Hyunul/loa-compare">로아 저울</Out>이 2부 표본으로 추정한 값입니다. 연마와 젬은 공개된 환산값이 없어 직접 넣어야 합니다.
        </p>
        <p>
          확률과 위상 경험치는 <Out href="https://m-lostark.game.onstove.com/Probability/%EB%A7%88%EB%A0%A5%20%EC%A3%BC%EC%9E%85">공식 확률 공개</Out>를 따릅니다.
          옵션 수치, 위상 배율(단계당 +15%), 1회 비용은 <Out href="https://arca.live/b/lostark/193242351">유저 가이드</Out> 값이라 장신구 일부는 게임 표시와 다를 수 있습니다.
        </p>
        <p>
          피해 증가는 근사치이며 게임의 전투력 숫자와 다릅니다. 스킬 위력·피해 1%는 위 환산값을 곱하고, 기본 공격력은 내 수치 대비 비율, 힘·민첩·지능은 주스탯
          대비 비율의 절반으로 봅니다. 최대 마나와 방어력은 0으로 칩니다.
        </p>
        <p>슬롯 순위는 주입 한 번에 기대되는 옵션 개선과 위상 상승을 더해 비용으로 나눈 값입니다. 더 좋은 결과가 나올 때만 저장한다고 가정합니다.</p>
        <p>스마일게이트와 관계없는 팬 제작 도구입니다.</p>
      </div>
    </Section>
  );
}
