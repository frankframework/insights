import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LifecyclePhase, ReleaseGraphComponent } from './release-graph.component';
import { ReleaseService, Release } from '../../services/release.service';
import { ReleaseNode, ReleaseNodeService } from './release-node.service';
import { ReleaseLinkService, SkipNode } from './release-link.service';
import { Router, NavigationEnd, ActivatedRoute, DefaultUrlSerializer, UrlTree, convertToParamMap } from '@angular/router';
import { map, of, ReplaySubject, throwError, BehaviorSubject } from 'rxjs';
import { ElementRef } from '@angular/core';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { parseVersionRanges, VersionRange } from '../../pipes/release-range';
import { TooltipService } from '../../components/tooltip/tooltip.service';

const rangesOf = (specification: string): VersionRange[] => parseVersionRanges(specification).ranges;

const phaseOfType = (type: LifecyclePhase['type']): LifecyclePhase => ({
  type,
  startX: 0,
  endX: 100,
  color: '',
  stroke: '',
});

const hoverPhase = (component: ReleaseGraphComponent, type: LifecyclePhase['type']): void => {
  component.showLifecyclePhaseTooltip(new MouseEvent('mouseenter', { clientX: 400, clientY: 300 }), phaseOfType(type));
};

describe('ReleaseGraphComponent', () => {
  let component: ReleaseGraphComponent;
  let fixture: ComponentFixture<ReleaseGraphComponent>;
  let mockReleaseService: jasmine.SpyObj<ReleaseService>;
  let mockNodeService: jasmine.SpyObj<ReleaseNodeService>;
  let mockLinkService: jasmine.SpyObj<ReleaseLinkService>;
  let routerEventsSubject: ReplaySubject<NavigationEnd>;
  let queryParametersSubject: BehaviorSubject<any>;
  const urlSerializer = new DefaultUrlSerializer();

  const mockReleaseData: Record<string, Release[]> = {
    master: [
      {
        id: '1',
        name: 'v1.0.0',
        tagName: 'v1',
        publishedAt: new Date(),
        lastScanned: new Date(),
        branch: { id: 'b1', name: 'master' },
      },
    ],
  };
  const mockReleases: Release[] = Object.values(mockReleaseData).flat();
  const mockNodes: ReleaseNode[] = [
    {
      id: '1',
      label: 'v1.0.0',
      position: { x: 100, y: 50 },
      branch: 'master',
      color: 'green',
      publishedAt: new Date(),
    },
  ];
  const mockLinks = [{ id: '1-2', source: '1', target: '2' }];
  const mockStructuredGroups = [new Map([['master', mockNodes]])];
  const mockReleaseNodeMap = new Map([['master', mockNodes]]);
  const mockTimelineScale = {
    startDate: new Date('2024-01-01'),
    endDate: new Date('2024-12-31'),
    pixelsPerDay: 2,
    totalDays: 365,
    quarters: [
      { label: 'Q1 2024', date: new Date('2024-01-01'), x: 0, labelX: 100, year: 2024, quarter: 1 },
      { label: 'Q2 2024', date: new Date('2024-04-01'), x: 200, labelX: 300, year: 2024, quarter: 2 },
    ],
    latestReleaseDate: new Date('2024-12-31'),
  };

  beforeEach(async () => {
    mockReleaseService = jasmine.createSpyObj('ReleaseService', ['getAllReleases']);
    mockNodeService = jasmine.createSpyObj('ReleaseNodeService', [
      'structureReleaseData',
      'calculateReleaseCoordinates',
      'assignReleaseColors',
      'applyMinimumSpacing',
      'getVersionInfo',
      'getDefaultRanges',
    ]);
    mockLinkService = jasmine.createSpyObj('ReleaseLinkService', [
      'createLinks',
      'createSkipNodes',
      'createSkipNodeLinks',
    ]);
    routerEventsSubject = new ReplaySubject<NavigationEnd>(1);
    queryParametersSubject = new BehaviorSubject<any>({});

    const mockRouter = {
      events: routerEventsSubject.asObservable(),
      url: '/graph',
      navigate: jasmine.createSpy('navigate').and.callFake((_commands: unknown[], extras: { queryParams: object }) => {
        queryParametersSubject.next({ ...extras.queryParams });
        return Promise.resolve(true);
      }),
      navigateByUrl: jasmine.createSpy('navigateByUrl'),
      parseUrl: jasmine.createSpy('parseUrl').and.callFake((url: string) => urlSerializer.parse(url)),
    };

    const mockActivatedRoute = {
      queryParamMap: queryParametersSubject.pipe(map((parameters) => convertToParamMap(parameters))),
    };

    await TestBed.configureTestingModule({
      imports: [ReleaseGraphComponent],
      providers: [
        { provide: ReleaseService, useValue: mockReleaseService },
        { provide: ReleaseNodeService, useValue: mockNodeService },
        { provide: ReleaseLinkService, useValue: mockLinkService },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    mockReleaseService.getAllReleases.and.returnValue(of(mockReleases));
    mockNodeService.structureReleaseData.and.returnValue(mockStructuredGroups);
    mockNodeService.calculateReleaseCoordinates.and.callFake(() => {
      mockNodeService.timelineScale = mockTimelineScale;
      return mockReleaseNodeMap;
    });
    mockNodeService.assignReleaseColors.and.returnValue();
    mockNodeService.timelineScale = mockTimelineScale;
    mockNodeService.applyMinimumSpacing.and.returnValue(mockNodes);
    mockNodeService.getVersionInfo.and.returnValue({ major: 1, minor: 0, patch: 0, type: 'major' });
    mockNodeService.getDefaultRanges.and.returnValue(rangesOf('[1.0,)'));
    mockLinkService.createLinks.and.returnValue(mockLinks);
    mockLinkService.createSkipNodes.and.returnValue([]);
    mockLinkService.createSkipNodeLinks.and.returnValue([]);

    fixture = TestBed.createComponent(ReleaseGraphComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('Lifecycle and Initialization', () => {
    it('should call the release service on initialization', () => {
      fixture.detectChanges();

      expect(mockReleaseService.getAllReleases).toHaveBeenCalledWith();
    });

    it('should set isLoading to false after data is loaded', () => {
      expect(component.isLoading()).toBe(true);
      fixture.detectChanges();

      expect(component.isLoading()).toBe(false);
    });

    it('should subscribe to router events on initialization', () => {
      fixture.detectChanges();

      expect((component as any).routerSubscription).toBeDefined();
      expect((component as any).routerSubscription.closed).toBe(false);
    });

    it('should unsubscribe from router events on ngOnDestroy', () => {
      fixture.detectChanges();
      const subscription = (component as any).routerSubscription;
      spyOn(subscription, 'unsubscribe');
      component.ngOnDestroy();

      expect(subscription.unsubscribe).toHaveBeenCalledWith();
    });
  });

  describe('Data Loading and Graph Building', () => {
    it('should successfully load and process releases', () => {
      fixture.detectChanges();

      expect(component.releases()).toEqual(mockReleases);
      expect(component.releaseNodes()).toEqual(mockNodes);
      expect(component.allLinks()).toEqual(mockLinks);
      expect(mockNodeService.structureReleaseData).toHaveBeenCalledWith(mockReleases, rangesOf('[1.0,)'));
    });

    it('should handle API errors gracefully', () => {
      mockReleaseService.getAllReleases.and.returnValue(throwError(() => new Error('API is down')));
      fixture.detectChanges();

      expect(component.releaseNodes()).toEqual([]);
    });
  });

  describe('User Interaction and UI Logic', () => {
    it('should update translateX on wheel event', () => {
      (component as any).minTranslateX = -1000;
      (component as any).maxTranslateX = 0;
      component.onWheel(new WheelEvent('wheel', { deltaY: 100 }));

      expect(component.translateX()).toBe(-100);
    });

    it('should navigate to release details using tagName on openReleaseNodeDetails', () => {
      const mockRouter = TestBed.inject(Router) as any;
      component.releases.set(mockReleases);

      component.openReleaseNodeDetails('1');

      const tree = mockRouter.navigateByUrl.calls.mostRecent().args[0] as UrlTree;

      expect(urlSerializer.serialize(tree)).toBe('/graph/v1');
    });

    it('should fall back to node id when release is not found on openReleaseNodeDetails', () => {
      const mockRouter = TestBed.inject(Router) as any;

      component.openReleaseNodeDetails('unknown-id');

      const tree = mockRouter.navigateByUrl.calls.mostRecent().args[0] as UrlTree;

      expect(urlSerializer.serialize(tree)).toBe('/graph/unknown-id');
    });
  });

  describe('Lifecycle phase tooltip', () => {
    let tooltipService: TooltipService;

    beforeEach(() => {
      tooltipService = TestBed.inject(TooltipService);
    });

    it('should show the active support window explanation', () => {
      hoverPhase(component, 'active');

      expect(tooltipService.tooltip()?.title).toBe('Active support window');
      expect(tooltipService.tooltip()?.details).toEqual([
        { value: 'Performance improvements, bug fixes and security updates' },
      ]);
    });

    it('should show the security support window explanation', () => {
      hoverPhase(component, 'security');

      expect(tooltipService.tooltip()?.title).toBe('Security support window');
      expect(tooltipService.tooltip()?.details).toEqual([{ value: 'Only CVE patches' }]);
    });

    it('should show the extended support window explanation', () => {
      hoverPhase(component, 'extended');

      expect(tooltipService.tooltip()?.title).toBe('Extended support window');
      expect(tooltipService.tooltip()?.details).toEqual([{ value: 'Bug fixes and security updates' }]);
    });

    it('should show the historical support window explanation', () => {
      hoverPhase(component, 'historical');

      expect(tooltipService.tooltip()?.title).toBe('Historical support window');
    });

    it('should position the tooltip at the pointer', () => {
      hoverPhase(component, 'active');

      expect(tooltipService.tooltip()?.left).toBe('400px');
    });

    it('should hide the tooltip on mouseleave', () => {
      hoverPhase(component, 'active');

      component.hideLifecyclePhaseTooltip();

      expect(tooltipService.tooltip()).toBeNull();
    });

    it('should not show the tooltip while dragging', () => {
      component.isDragging = true;

      hoverPhase(component, 'active');

      expect(tooltipService.tooltip()).toBeNull();
    });

    it('should hide the tooltip when dragging starts', () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      (component as any).svgElement = (): ElementRef<SVGSVGElement> => new ElementRef(svg);
      hoverPhase(component, 'active');

      component.onMouseDown(new MouseEvent('mousedown', { clientX: 10 }));

      expect(tooltipService.tooltip()).toBeNull();
    });

    it('should hide the tooltip on destroy', () => {
      hoverPhase(component, 'active');

      component.ngOnDestroy();

      expect(tooltipService.tooltip()).toBeNull();
    });
  });

  describe('Touch Events', () => {
    let mockTouchEvent: jasmine.SpyObj<TouchEvent>;
    let mockTouch: Touch;

    beforeEach(() => {
      mockTouch = { clientX: 100, clientY: 200 } as Touch;
      mockTouchEvent = jasmine.createSpyObj<TouchEvent>('TouchEvent', ['preventDefault', 'stopPropagation']);
      Object.defineProperty(mockTouchEvent, 'touches', {
        get: () => [mockTouch],
        configurable: true,
      });

      const mockSvgElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      (component as any).svgElement = (): ElementRef<SVGSVGElement> => new ElementRef(mockSvgElement);
    });

    describe('onTouchStart', () => {
      it('should set isDragging to true and capture initial position on single touch', () => {
        component.onTouchStart(mockTouchEvent);

        expect(component.isDragging).toBe(true);
        expect((component as any).lastPositionX).toBe(100);
        expect((component as any).touchStartX).toBe(100);
        expect((component as any).touchStartY).toBe(200);
        expect((component as any).isTouchDragging).toBe(false);
        expect(mockTouchEvent.preventDefault).toHaveBeenCalledWith();
      });

      it('should not set isDragging when multiple touches are detected', () => {
        const multiTouch = { clientX: 150 } as Touch;
        Object.defineProperty(mockTouchEvent, 'touches', {
          get: () => [mockTouch, multiTouch],
          configurable: true,
        });

        component.onTouchStart(mockTouchEvent);

        expect(component.isDragging).toBe(false);
        expect(mockTouchEvent.preventDefault).toHaveBeenCalledWith();
      });
    });

    describe('onTouchMove', () => {
      beforeEach(() => {
        (component as any).minTranslateX = -1000;
        (component as any).maxTranslateX = 500;
        component.translateX.set(0);
        spyOn(component as any, 'updateStickyBranchLabels');
      });

      it('should update translateX when dragging with single touch', () => {
        component.isDragging = true;
        (component as any).lastPositionX = 100;

        const newTouch = { clientX: 150 } as Touch;
        Object.defineProperty(mockTouchEvent, 'touches', {
          get: () => [newTouch],
          configurable: true,
        });

        component.onTouchMove(mockTouchEvent);

        expect(component.translateX()).toBe(50);
        expect((component as any).lastPositionX).toBe(150);
        expect(mockTouchEvent.preventDefault).toHaveBeenCalledWith();
        expect((component as any).updateStickyBranchLabels).toHaveBeenCalledWith();
      });

      it('should respect minimum translateX boundary', () => {
        component.isDragging = true;
        (component as any).lastPositionX = 100;
        component.translateX.set(-900);

        const newTouch = { clientX: 0 } as Touch;
        Object.defineProperty(mockTouchEvent, 'touches', {
          get: () => [newTouch],
          configurable: true,
        });

        component.onTouchMove(mockTouchEvent);

        expect(component.translateX()).toBe(-1000);
      });
    });

    describe('onTouchEnd', () => {
      it('should set isDragging to false', () => {
        component.isDragging = true;

        component.onTouchEnd();

        expect(component.isDragging).toBe(false);
      });

      it('should reset isTouchDragging flag', () => {
        (component as any).isTouchDragging = true;

        component.onTouchEnd();

        expect((component as any).isTouchDragging).toBe(false);
      });
    });

    describe('Drag Detection in onTouchMove', () => {
      beforeEach(() => {
        (component as any).minTranslateX = -1000;
        (component as any).maxTranslateX = 500;
        component.translateX.set(0);
        component.isDragging = true;
        (component as any).touchStartX = 100;
        (component as any).touchStartY = 200;
        (component as any).lastPositionX = 100;
        (component as any).isTouchDragging = false;
        spyOn(component as any, 'updateStickyBranchLabels');
      });

      it('should detect drag when horizontal movement exceeds 10px', () => {
        const newTouch = { clientX: 115, clientY: 200 } as Touch;
        Object.defineProperty(mockTouchEvent, 'touches', {
          get: () => [newTouch],
          configurable: true,
        });

        component.onTouchMove(mockTouchEvent);

        expect((component as any).isTouchDragging).toBe(true);
      });

      it('should detect drag when vertical movement exceeds 10px', () => {
        const newTouch = { clientX: 100, clientY: 215 } as Touch;
        Object.defineProperty(mockTouchEvent, 'touches', {
          get: () => [newTouch],
          configurable: true,
        });

        component.onTouchMove(mockTouchEvent);

        expect((component as any).isTouchDragging).toBe(true);
      });
    });

    describe('onNodeTouchEnd', () => {
      let mockRouter: any;

      beforeEach(() => {
        mockRouter = TestBed.inject(Router) as any;
      });

      it('should open release node details when tap detected (no drag)', () => {
        component.releases.set(mockReleases);
        (component as any).isTouchDragging = false;

        component.onNodeTouchEnd(mockTouchEvent, '1');

        expect(mockTouchEvent.stopPropagation).toHaveBeenCalledWith();
        const tree = mockRouter.navigateByUrl.calls.mostRecent().args[0] as UrlTree;

        expect(urlSerializer.serialize(tree)).toBe('/graph/v1');
      });

      it('should not open release node details when drag detected', () => {
        (component as any).isTouchDragging = true;

        component.onNodeTouchEnd(mockTouchEvent, 'release-123');

        expect(mockTouchEvent.stopPropagation).toHaveBeenCalledWith();
        expect(mockRouter.navigateByUrl).not.toHaveBeenCalled();
      });
    });

    describe('onSkipNodeTouchEnd', () => {
      beforeEach(() => {
        component.skipNodes.set([{ id: 'skip-1', label: 'Skip 1', x: 100, y: 200, skippedCount: 5, skippedVersions: [] }]);
      });

      it('should open skip node modal when tap detected (no drag)', () => {
        (component as any).isTouchDragging = false;

        component.onSkipNodeTouchEnd(mockTouchEvent, 'skip-1');

        expect(mockTouchEvent.stopPropagation).toHaveBeenCalledWith();
        expect(component.dataForSkipModal()).toEqual({
          id: 'skip-1',
          label: 'Skip 1',
          x: 100,
          y: 200,
          skippedCount: 5,
          skippedVersions: [],
        });
      });

      it('should not open skip node modal when drag detected', () => {
        (component as any).isTouchDragging = true;

        component.onSkipNodeTouchEnd(mockTouchEvent, 'skip-1');

        expect(mockTouchEvent.stopPropagation).toHaveBeenCalledWith();
        expect(component.dataForSkipModal()).toBeNull();
      });
    });
  });

  describe('Timeline and Quarter Markers', () => {
    it('should load quarter markers from the node service timeline scale', () => {
      spyOn<any>(component, 'extendQuarterMarkersToLifecycleEnd').and.returnValue(mockTimelineScale.quarters);
      fixture.detectChanges();

      expect(component.quarterMarkers()).toBeDefined();
      expect(component.quarterMarkers().length).toBe(2);
      expect(component.quarterMarkers()[0].label).toBe('Q1 2024');
    });

    it('should handle missing timeline scale gracefully', () => {
      mockNodeService.timelineScale = null;

      mockNodeService.calculateReleaseCoordinates.and.callFake(() => {
        return mockReleaseNodeMap;
      });

      fixture.detectChanges();

      expect(component.quarterMarkers()).toEqual([]);
    });

    describe('current quarter highlight', () => {
      beforeEach(() => {
        jasmine.clock().install();
      });

      afterEach(() => {
        jasmine.clock().uninstall();
      });

      it('should highlight the quarter that contains today', () => {
        jasmine.clock().mockDate(new Date(2024, 4, 15));
        component.quarterMarkers.set(mockTimelineScale.quarters);

        const currentQuarter = component.currentQuarter();

        expect(currentQuarter?.label).toBe('Q2 2024');
        expect(currentQuarter?.startX).toBe(200);
        expect(currentQuarter!.endX).toBeGreaterThan(currentQuarter!.startX);
      });

      it('should move the highlight along when a new quarter starts', () => {
        jasmine.clock().mockDate(new Date(2024, 2, 31));
        component.quarterMarkers.set(mockTimelineScale.quarters);

        expect(component.currentQuarter()?.label).toBe('Q1 2024');

        jasmine.clock().mockDate(new Date(2024, 3, 1));
        component.quarterMarkers.set([...mockTimelineScale.quarters]);

        expect(component.currentQuarter()?.label).toBe('Q2 2024');
      });

      it('should not highlight a quarter when today is outside the timeline', () => {
        jasmine.clock().mockDate(new Date(2030, 0, 1));
        component.quarterMarkers.set(mockTimelineScale.quarters);

        expect(component.currentQuarter()).toBeNull();
      });

      it('should render the band and the highlighted label for the current quarter', () => {
        jasmine.clock().mockDate(new Date(2024, 4, 15));
        spyOn<any>(component, 'extendQuarterMarkersToLifecycleEnd').and.returnValue(mockTimelineScale.quarters);
        fixture.detectChanges();
        fixture.detectChanges();

        const element: HTMLElement = fixture.nativeElement;
        const highlightedLabels = element.querySelectorAll('[data-cy="current-quarter-label"]');

        expect(element.querySelector('[data-cy="current-quarter-band"]')).not.toBeNull();
        expect(highlightedLabels.length).toBe(1);
        expect(highlightedLabels[0].textContent?.trim()).toBe('Q2 2024');
      });
    });
  });

  describe('Release Range Functionality', () => {
    it('should write the default range into the url when none is given', () => {
      const mockRouter = TestBed.inject(Router) as any;

      fixture.detectChanges();

      expect(mockRouter.navigate).toHaveBeenCalledWith([], {
        queryParams: { range: '[1.0,)' },
        replaceUrl: true,
      });

      expect(component.releaseRanges()).toEqual(rangesOf('[1.0,)'));
    });

    it('should read the range from the url', () => {
      fixture.detectChanges();
      queryParametersSubject.next({ range: '[1.0,9.3.2]' });

      expect(component.releaseRanges()).toEqual(rangesOf('[1.0,9.3.2]'));
    });

    it('should rebuild the graph when the range changes', () => {
      fixture.detectChanges();
      mockNodeService.structureReleaseData.calls.reset();

      queryParametersSubject.next({ range: '[1.0]' });

      expect(mockNodeService.structureReleaseData).toHaveBeenCalledWith(mockReleases, rangesOf('[1.0]'));
    });

    it('should not rebuild the graph when the range is unchanged', () => {
      fixture.detectChanges();
      queryParametersSubject.next({ range: '[1.0]' });
      mockNodeService.structureReleaseData.calls.reset();

      queryParametersSubject.next({ range: '[1.0]' });

      expect(mockNodeService.structureReleaseData).not.toHaveBeenCalled();
    });

    it('should widen the range with a requested one', () => {
      const mockRouter = TestBed.inject(Router) as any;
      fixture.detectChanges();
      queryParametersSubject.next({ range: '[1.0]' });

      component.onRangeRequested(rangesOf('[8.3]'));

      expect(mockRouter.navigate).toHaveBeenCalledWith([], {
        queryParams: { range: '[1.0],[8.3]' },
        replaceUrl: true,
      });
    });

    it('should fold a requested range into an overlapping one', () => {
      const mockRouter = TestBed.inject(Router) as any;
      fixture.detectChanges();
      queryParametersSubject.next({ range: '[1.0,9.3.2]' });

      component.onRangeRequested(rangesOf('[9.3,9.4)'));

      expect(mockRouter.navigate).toHaveBeenCalledWith([], {
        queryParams: { range: '[1.0,9.4)' },
        replaceUrl: true,
      });
    });

    it('should close the skip modal after a range was requested', () => {
      fixture.detectChanges();
      component.dataForSkipModal.set({ id: 'skip-1', x: 0, y: 0, skippedCount: 1, skippedVersions: [], label: '' });

      component.onRangeRequested(rangesOf('[7.2]'));

      expect(component.dataForSkipModal()).toBeNull();
    });

    it('should report an invalid range instead of drawing a graph', () => {
      fixture.detectChanges();

      queryParametersSubject.next({ range: '[9.0' });

      expect(component.rangeMessage()).toBe('"[9.0" is not a valid version range: it is missing a closing bracket.');
      expect(component.releaseNodes()).toEqual([]);
      expect(component.isLoading()).toBeFalse();
    });

    it('should report a range that no release falls into', () => {
      fixture.detectChanges();

      queryParametersSubject.next({ range: '[8.0]' });

      expect(component.rangeMessage()).toBe('No releases were found for [8.0].');
      expect(component.releaseNodes()).toEqual([]);
    });

    it('should draw the graph again once the range is valid', () => {
      fixture.detectChanges();
      queryParametersSubject.next({ range: '[9.0' });

      queryParametersSubject.next({ range: '[1.0]' });

      expect(component.rangeMessage()).toBeNull();
      expect(component.releaseNodes()).toEqual(mockNodes);
    });

    it('should tell the default range apart from a range of its own', () => {
      fixture.detectChanges();

      expect(component.isDefaultRange()).toBeTrue();

      queryParametersSubject.next({ range: '[1.0]' });

      expect(component.isDefaultRange()).toBeFalse();
    });

    it('should keep the range on release detail links', () => {
      fixture.detectChanges();
      queryParametersSubject.next({ range: '[1.0]' });

      expect(component.graphQueryParams()).toEqual({ range: '[1.0]' });
    });

    it('should not blow up the scale when the whitelist leaves only the master row', () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      Object.defineProperty(svg, 'clientWidth', { get: () => 1000 });
      Object.defineProperty(svg, 'clientHeight', { get: () => 800 });
      (component as any).svgElement = (): ElementRef<SVGSVGElement> => new ElementRef(svg);
      component.allLinks.set([]);

      const masterOnlyNodes: ReleaseNode[] = [
        { id: 'm1', label: 'v7.1', position: { x: 100, y: 0 }, branch: 'master', color: '', publishedAt: new Date() },
        { id: 'm2', label: 'v7.2', position: { x: 300, y: 0 }, branch: 'master', color: '', publishedAt: new Date() },
      ];

      (component as any).calculateViewBox(masterOnlyNodes);

      expect(component.scale()).toBeLessThanOrEqual(2);
    });

    it('should drop the range from the url and land on the default one again', () => {
      const mockRouter = TestBed.inject(Router) as any;
      fixture.detectChanges();
      queryParametersSubject.next({ range: '[1.0]' });

      component.resetRange();

      expect(mockRouter.navigate).toHaveBeenCalledWith([], { queryParams: {}, replaceUrl: true });
      expect(component.releaseRanges()).toEqual(rangesOf('[1.0,)'));
    });

    it('should keep the nightly parameter when the range changes', () => {
      const mockRouter = TestBed.inject(Router) as any;
      fixture.detectChanges();
      queryParametersSubject.next({ nightly: '', range: '[1.0]' });

      component.onRangeRequested(rangesOf('[7.1]'));

      expect(mockRouter.navigate).toHaveBeenCalledWith([], {
        queryParams: { nightly: '', range: '[1.0],[7.1]' },
        replaceUrl: true,
      });
    });
  });

  describe('Nightly Toggle Functionality', () => {
    it('should navigate to add nightly param when nightlies are hidden', () => {
      const mockRouter = TestBed.inject(Router) as any;
      component.showNightlies.set(false);

      component.toggleNightlies();

      expect(mockRouter.navigate).toHaveBeenCalledWith([], { queryParams: { nightly: '' }, replaceUrl: true });
    });

    it('should navigate to remove nightly param when nightlies are shown', () => {
      const mockRouter = TestBed.inject(Router) as any;
      component.showNightlies.set(true);

      component.toggleNightlies();

      expect(mockRouter.navigate).toHaveBeenCalledWith([], { queryParams: {}, replaceUrl: true });
    });

    it('should return all nodes when showNightlies is true', () => {
      const nightlyNode: ReleaseNode = {
        id: 'nightly-1',
        label: 'v1.0.0-nightly',
        position: { x: 100, y: 100 },
        branch: 'release',
        color: 'darkblue',
        publishedAt: new Date(),
      };
      const regularNode: ReleaseNode = {
        id: 'regular-1',
        label: 'v1.0.0',
        position: { x: 200, y: 0 },
        branch: 'master',
        color: 'green',
        publishedAt: new Date(),
      };
      component.releaseNodes.set([regularNode, nightlyNode]);
      component.showNightlies.set(true);

      expect(component.visibleReleaseNodes()).toEqual([regularNode, nightlyNode]);
    });

    it('should filter out nightly nodes when showNightlies is false', () => {
      const nightlyNode: ReleaseNode = {
        id: 'nightly-1',
        label: 'v1.0.0-nightly',
        position: { x: 100, y: 100 },
        branch: 'release',
        color: 'darkblue',
        publishedAt: new Date(),
      };
      const regularNode: ReleaseNode = {
        id: 'regular-1',
        label: 'v1.0.0',
        position: { x: 200, y: 0 },
        branch: 'master',
        color: 'green',
        publishedAt: new Date(),
      };
      component.releaseNodes.set([regularNode, nightlyNode]);
      component.showNightlies.set(false);

      const visible = component.visibleReleaseNodes();

      expect(visible.length).toBe(1);
      expect(visible[0]).toBe(regularNode);
    });

    describe('isNightlyNode detection', () => {
      it('should identify nightly nodes with nightly keyword', () => {
        const nightlyNode: ReleaseNode = {
          id: 'nightly-1',
          label: 'v1.0.0-NIGHTLY',
          position: { x: 100, y: 100 },
          branch: 'release',
          color: 'darkblue',
          publishedAt: new Date(),
        };
        component.releaseNodes.set([nightlyNode]);
        component.showNightlies.set(false);

        const visible = component.visibleReleaseNodes();

        expect(visible.length).toBe(0);
      });

      it('should identify date-pattern nodes as nightly', () => {
        const dateNode: ReleaseNode = {
          id: 'date-1',
          label: 'v1.0.0-20241201.120000',
          position: { x: 100, y: 100 },
          branch: 'release',
          color: 'darkblue',
          publishedAt: new Date(),
        };
        component.releaseNodes.set([dateNode]);
        component.showNightlies.set(false);

        const visible = component.visibleReleaseNodes();

        expect(visible.length).toBe(0);
      });

      it('should not consider mini nodes as nightly', () => {
        const miniNode: ReleaseNode = {
          id: 'mini-1',
          label: 'v1.0.0-nightly',
          position: { x: 100, y: 100 },
          branch: 'release',
          color: 'white',
          publishedAt: new Date(),
          isMiniNode: true,
        };
        component.releaseNodes.set([miniNode]);
        component.showNightlies.set(false);

        const visible = component.visibleReleaseNodes();

        expect(visible.length).toBe(1);
        expect(visible[0]).toBe(miniNode);
      });

      it('should not consider nodes at y=0 (master branch) as nightly', () => {
        const masterNode: ReleaseNode = {
          id: 'master-1',
          label: 'v1.0.0-nightly',
          position: { x: 100, y: 0 },
          branch: 'master',
          color: 'green',
          publishedAt: new Date(),
        };
        component.releaseNodes.set([masterNode]);
        component.showNightlies.set(false);

        const visible = component.visibleReleaseNodes();

        expect(visible.length).toBe(1);
        expect(visible[0]).toBe(masterNode);
      });
    });

    describe('visibleLinks filtering', () => {
      it('should return all links when showNightlies is true', () => {
        const link1 = { id: '1-2', source: '1', target: '2' };
        const link2 = { id: '2-3', source: '2', target: '3' };
        component.allLinks.set([link1, link2]);
        component.showNightlies.set(true);

        expect(component.visibleLinks()).toEqual([link1, link2]);
      });

      it('should filter out links where source is nightly', () => {
        const nightlyNode: ReleaseNode = {
          id: 'nightly-1',
          label: 'v1.0.0-nightly',
          position: { x: 100, y: 100 },
          branch: 'release',
          color: 'darkblue',
          publishedAt: new Date(),
        };
        const regularNode: ReleaseNode = {
          id: 'regular-1',
          label: 'v1.0.0',
          position: { x: 200, y: 0 },
          branch: 'master',
          color: 'green',
          publishedAt: new Date(),
        };
        component.releaseNodes.set([nightlyNode, regularNode]);
        component.allLinks.set([{ id: 'nightly-1-regular-1', source: 'nightly-1', target: 'regular-1' }]);
        component.showNightlies.set(false);

        const visible = component.visibleLinks();

        expect(visible.length).toBe(0);
      });

      it('should filter out links where target is nightly', () => {
        const nightlyNode: ReleaseNode = {
          id: 'nightly-1',
          label: 'v1.0.0-nightly',
          position: { x: 100, y: 100 },
          branch: 'release',
          color: 'darkblue',
          publishedAt: new Date(),
        };
        const regularNode: ReleaseNode = {
          id: 'regular-1',
          label: 'v1.0.0',
          position: { x: 200, y: 0 },
          branch: 'master',
          color: 'green',
          publishedAt: new Date(),
        };
        component.releaseNodes.set([regularNode, nightlyNode]);
        component.allLinks.set([{ id: 'regular-1-nightly-1', source: 'regular-1', target: 'nightly-1' }]);
        component.showNightlies.set(false);

        const visible = component.visibleLinks();

        expect(visible.length).toBe(0);
      });

      it('should keep links between non-nightly nodes', () => {
        const regularNode1: ReleaseNode = {
          id: 'regular-1',
          label: 'v1.0.0',
          position: { x: 100, y: 0 },
          branch: 'master',
          color: 'green',
          publishedAt: new Date(),
        };
        const regularNode2: ReleaseNode = {
          id: 'regular-2',
          label: 'v1.0.1',
          position: { x: 200, y: 0 },
          branch: 'master',
          color: 'green',
          publishedAt: new Date(),
        };
        component.releaseNodes.set([regularNode1, regularNode2]);
        component.allLinks.set([{ id: 'regular-1-regular-2', source: 'regular-1', target: 'regular-2' }]);
        component.showNightlies.set(false);

        const visible = component.visibleLinks();

        expect(visible.length).toBe(1);
        expect(visible[0].id).toBe('regular-1-regular-2');
      });
    });
  });

  describe('(private) findNodeById', () => {
    // eslint-disable-next-line no-unused-vars
    let findNodeById: (_id: string) => ReleaseNode | undefined;

    beforeEach(() => {
      findNodeById = (component as any).findNodeById.bind(component);
    });

    it('should find a regular release node', () => {
      component.releaseNodes.set([
        { id: 'node-1', position: { x: 100, y: 0 } } as ReleaseNode,
        { id: 'node-2', position: { x: 200, y: 0 } } as ReleaseNode,
      ]);

      expect(findNodeById('node-2')).toBe(component.releaseNodes()[1]);
    });

    it('should find a skip node', () => {
      component.skipNodes.set([{ id: 'skip-1', x: 150, y: 0, label: 'skip' } as SkipNode]);
      const result = findNodeById('skip-1');

      expect(result).toBeDefined();
      expect(result?.id).toBe('skip-1');
      expect(result?.position).toEqual({ x: 150, y: 0 });
    });

    it('should return undefined for a non-existent ID', () => {
      component.releaseNodes.set([{ id: 'node-1' } as ReleaseNode]);
      component.skipNodes.set([{ id: 'skip-1' } as SkipNode]);

      expect(findNodeById('non-existent')).toBeUndefined();
    });

    it('should create a start-node relative to the first node (no initial skip)', () => {
      component.releaseNodes.set([{ id: 'node-1', position: { x: 400, y: 0 } } as ReleaseNode]);
      component.skipNodes.set([]);

      const result = findNodeById('start-node-node-1');

      expect(result).toBeDefined();
      expect(result?.id).toBe('start-node-node-1');
      expect(result?.position).toEqual({ x: 100, y: 0 });
    });

    it('should create a start-node relative to the initial skip node', () => {
      component.releaseNodes.set([{ id: 'node-1', position: { x: 800, y: 0 } } as ReleaseNode]);
      component.skipNodes.set([{ id: 'skip-initial-node-1', x: 400, y: 0 } as SkipNode]);

      const result = findNodeById('start-node-node-1');

      expect(result).toBeDefined();
      expect(result?.id).toBe('start-node-node-1');
      expect(result?.position).toEqual({ x: 100, y: 0 });
    });
  });

  describe('calculateViewBox', () => {
    const viewportWidth = 1000;
    const viewportHeight = 800;
    const nodes: ReleaseNode[] = [
      { id: 'a', position: { x: 0, y: 100 } } as ReleaseNode,
      { id: 'b', position: { x: 3000, y: 500 } } as ReleaseNode,
    ];
    const lifecycleEndX = 8000;

    beforeEach(() => {
      (component as any).svgElement = (): ElementRef<SVGSVGElement> =>
        ({
          nativeElement: { clientWidth: viewportWidth, clientHeight: viewportHeight },
        }) as ElementRef<SVGSVGElement>;
      component.allLinks.set([]);
      component.branchLifecycles.set([]);
      component.quarterMarkers.set([]);
    });

    function withLifecycleWindow(endX: number = lifecycleEndX): void {
      component.branchLifecycles.set([
        {
          branchLabel: '7.7',
          y: 100,
          phases: [{ type: 'active', startX: 0, endX, color: '', stroke: '' }],
        },
      ]);
    }

    it('should allow scrolling until the last lifecycle window is in view', () => {
      withLifecycleWindow();

      (component as any).calculateViewBox(nodes);

      const lifecycleEndOnScreen = lifecycleEndX * component.scale() + (component as any).minTranslateX;

      expect(lifecycleEndOnScreen).toBeLessThanOrEqual(viewportWidth);
    });

    it('should not bound the horizontal scrolling by the release nodes alone', () => {
      (component as any).calculateViewBox(nodes);
      const boundaryWithoutLifecycles = (component as any).minTranslateX;

      withLifecycleWindow();
      (component as any).calculateViewBox(nodes);

      expect((component as any).minTranslateX).toBeLessThan(boundaryWithoutLifecycles);
    });

    it('should end the horizontal scrolling on the last quarter line', () => {
      withLifecycleWindow();
      const lastQuarterX = lifecycleEndX + 500;
      component.quarterMarkers.set([
        {
          label: 'Q1 2030',
          date: new Date('2030-01-01'),
          x: lastQuarterX,
          labelX: lastQuarterX,
          year: 2030,
          quarter: 1,
        },
      ]);

      (component as any).calculateViewBox(nodes);

      const lastQuarterOnScreen = lastQuarterX * component.scale() + (component as any).minTranslateX;

      expect(lastQuarterOnScreen).toBeLessThanOrEqual(viewportWidth);
      expect(lastQuarterOnScreen).toBeGreaterThan(viewportWidth * 0.9);
    });

    it('should open the graph on the latest release regardless of the lifecycle length', () => {
      withLifecycleWindow(4000);
      (component as any).calculateViewBox(nodes);
      const initialTranslateXWithShortLifecycles = component.translateX();

      withLifecycleWindow(lifecycleEndX);
      (component as any).calculateViewBox(nodes);

      expect(component.translateX()).toBe(initialTranslateXWithShortLifecycles);
    });
  });

  describe('Extended Support Functionality', () => {
    describe('Query Parameter Detection', () => {
      it('should set extendedSupportLevel to 0 by default', () => {
        fixture.detectChanges();

        expect(component.extendedSupportLevel()).toBe(0);
      });

      it('should set extendedSupportLevel to 1 when a bare extended param is present', () => {
        queryParametersSubject.next({ extended: '' });
        fixture.detectChanges();

        expect(component.extendedSupportLevel()).toBe(1);
      });

      it('should set extendedSupportLevel to the requested amount of windows', () => {
        queryParametersSubject.next({ extended: '3' });
        fixture.detectChanges();

        expect(component.extendedSupportLevel()).toBe(3);
      });

      it('should cap extendedSupportLevel at 3', () => {
        queryParametersSubject.next({ extended: '7' });
        fixture.detectChanges();

        expect(component.extendedSupportLevel()).toBe(3);
      });

      it('should set extendedSupportLevel to 0 when extended param is removed', () => {
        queryParametersSubject.next({ extended: '' });
        fixture.detectChanges();

        expect(component.extendedSupportLevel()).toBe(1);

        queryParametersSubject.next({});

        expect(component.extendedSupportLevel()).toBe(0);
      });

      it('should rebuild graph when extended mode changes', () => {
        fixture.detectChanges();
        component.releases.set(mockReleases);
        spyOn<any>(component, 'buildReleaseGraph');

        queryParametersSubject.next({ extended: '' });

        expect((component as any).buildReleaseGraph).toHaveBeenCalledWith(mockStructuredGroups);
      });

      it('should rebuild graph when the extended support level changes', () => {
        queryParametersSubject.next({ extended: '1' });
        fixture.detectChanges();
        component.releases.set(mockReleases);
        spyOn<any>(component, 'buildReleaseGraph');

        queryParametersSubject.next({ extended: '2' });

        expect((component as any).buildReleaseGraph).toHaveBeenCalledWith(mockStructuredGroups);
      });
    });

    describe('calculateSupportEndDate', () => {
      let calculateSupportEndDate: any;

      beforeEach(() => {
        calculateSupportEndDate = (component as any).calculateSupportEndDate.bind(component);
      });

      it('should calculate standard support end date for major version', () => {
        component.extendedSupportLevel.set(0);
        const startDate = new Date('2024-01-01');
        const endDate = calculateSupportEndDate(startDate, 4, true);

        expect(endDate.getFullYear()).toBe(2025);
        expect(endDate.getMonth()).toBe(0);
      });

      it('should calculate extended support end date for major version', () => {
        component.extendedSupportLevel.set(1);
        const startDate = new Date('2024-01-01');
        const endDate = calculateSupportEndDate(startDate, 4, true);

        expect(endDate.getFullYear()).toBe(2025);
        expect(endDate.getMonth()).toBe(6);
      });

      it('should add an extra half year per extended level for major version', () => {
        component.extendedSupportLevel.set(3);
        const startDate = new Date('2024-01-01');
        const endDate = calculateSupportEndDate(startDate, 4, true);

        expect(endDate.getFullYear()).toBe(2026);
        expect(endDate.getMonth()).toBe(6);
      });

      it('should calculate standard support end date for minor version', () => {
        component.extendedSupportLevel.set(0);
        const startDate = new Date('2024-01-01');
        const endDate = calculateSupportEndDate(startDate, 2, false);

        expect(endDate.getFullYear()).toBe(2024);
        expect(endDate.getMonth()).toBe(6);
      });

      it('should calculate extended support end date for minor version', () => {
        component.extendedSupportLevel.set(1);
        const startDate = new Date('2024-01-01');
        const endDate = calculateSupportEndDate(startDate, 2, false);

        expect(endDate.getFullYear()).toBe(2024);
        expect(endDate.getMonth()).toBe(9);
      });

      it('should add an extra quarter per extended level for minor version', () => {
        component.extendedSupportLevel.set(3);
        const startDate = new Date('2024-01-01');
        const endDate = calculateSupportEndDate(startDate, 2, false);

        expect(endDate.getFullYear()).toBe(2025);
        expect(endDate.getMonth()).toBe(3);
      });
    });

    describe('calculatePhaseBoundaries', () => {
      let calculatePhaseBoundaries: any;
      const mockScale = { startDate: new Date('2024-01-01'), pixelsPerDay: 2 };

      beforeEach(() => {
        calculatePhaseBoundaries = (component as any).calculatePhaseBoundaries.bind(component);
      });

      it('should calculate 2-phase boundaries in standard mode', () => {
        component.extendedSupportLevel.set(0);
        const result = calculatePhaseBoundaries(new Date('2024-01-01'), 0, 1000, 6, mockScale);

        expect(result.greenPhaseEndX).toBe(500);
        expect(result.extendedPhaseEndsX).toEqual([]);
      });

      it('should calculate 3-phase boundaries in extended mode for major version', () => {
        component.extendedSupportLevel.set(1);
        const result = calculatePhaseBoundaries(new Date('2024-01-01'), 0, 1000, 6, mockScale);

        expect(result.greenPhaseEndX).toBeGreaterThan(0);
        expect(result.extendedPhaseEndsX.length).toBe(1);
        expect(result.extendedPhaseEndsX[0]).toBeGreaterThan(result.greenPhaseEndX);
      });

      it('should calculate one boundary per extended support level', () => {
        component.extendedSupportLevel.set(3);
        const result = calculatePhaseBoundaries(new Date('2024-01-01'), 0, 1000, 6, mockScale);

        expect(result.extendedPhaseEndsX.length).toBe(3);
        expect(result.extendedPhaseEndsX[0]).toBeGreaterThan(result.greenPhaseEndX);
        expect(result.extendedPhaseEndsX[1]).toBeGreaterThan(result.extendedPhaseEndsX[0]);
        expect(result.extendedPhaseEndsX[2]).toBeGreaterThan(result.extendedPhaseEndsX[1]);
      });
    });

    describe('createLifecyclePhases', () => {
      let createLifecyclePhases: any;

      beforeEach(() => {
        createLifecyclePhases = (component as any).createLifecyclePhases.bind(component);
      });

      it('should create 2 phases in standard mode', () => {
        const phases = createLifecyclePhases(0, 500, [], 1000, false);

        expect(phases.length).toBe(2);
        expect(phases[0].color).toContain('144, 238, 144');
        expect(phases[1].color).toContain('251, 146, 60');
      });

      it('should create 3 phases in extended mode', () => {
        const phases = createLifecyclePhases(0, 333, [666], 1000, false);

        expect(phases.length).toBe(3);
        expect(phases[0].color).toContain('144, 238, 144');
        expect(phases[1].color).toContain('59, 130, 246');
        expect(phases[2].color).toContain('251, 146, 60');
      });

      it('should create an extended phase per boundary', () => {
        const phases = createLifecyclePhases(0, 250, [500, 750], 1000, false);

        expect(phases.length).toBe(4);
        expect(phases[1].color).toContain('59, 130, 246');
        expect(phases[2].color).toContain('59, 130, 246');
        expect(phases[3].color).toContain('251, 146, 60');
      });

      it('should label phases by support window type', () => {
        const phases = createLifecyclePhases(0, 250, [500], 1000, false);

        expect(phases.map((phase: LifecyclePhase) => phase.type)).toEqual(['active', 'extended', 'security']);
      });

      it('should label all phases as historical when outdated', () => {
        const phases = createLifecyclePhases(0, 250, [500], 1000, true);

        expect(phases.map((phase: LifecyclePhase) => phase.type)).toEqual(['historical', 'historical', 'historical']);
      });

      it('should use outdated colors when isOutdated is true', () => {
        const phases = createLifecyclePhases(0, 500, [], 1000, true);

        expect(phases[0].color).toContain('210, 210, 210');
        expect(phases[1].color).toContain('210, 210, 210');
      });

      it('should create phases with correct boundaries', () => {
        const phases = createLifecyclePhases(0, 300, [600], 900, false);

        expect(phases[0].startX).toBe(0);
        expect(phases[0].endX).toBe(300);
        expect(phases[1].startX).toBe(300);
        expect(phases[1].endX).toBe(600);
        expect(phases[2].startX).toBe(600);
        expect(phases[2].endX).toBe(900);
      });

      it('should chain the extended phases without gaps', () => {
        const phases = createLifecyclePhases(0, 200, [400, 600, 800], 1000, false);

        expect(phases.map((phase: LifecyclePhase) => [phase.startX, phase.endX])).toEqual([
          [0, 200],
          [200, 400],
          [400, 600],
          [600, 800],
          [800, 1000],
        ]);
      });
    });

    describe('findMajorMinorRelease', () => {
      let findMajorMinorRelease: any;

      beforeEach(() => {
        findMajorMinorRelease = (component as any).findMajorMinorRelease.bind(component);
      });

      it('should find a major.minor.0 release', () => {
        component.releases.set([
          { id: '1', name: 'v7.0.0', publishedAt: new Date() } as Release,
          { id: '2', name: 'v7.0.1', publishedAt: new Date() } as Release,
        ]);

        const result = findMajorMinorRelease('7.0');

        expect(result).toBeDefined();
        expect(result?.name).toBe('v7.0.0');
      });

      it('should find release without v prefix', () => {
        component.releases.set([{ id: '1', name: '7.0.0', publishedAt: new Date() } as Release]);

        const result = findMajorMinorRelease('7.0');

        expect(result).toBeDefined();
        expect(result?.name).toBe('7.0.0');
      });

      it('should not find nightly releases', () => {
        component.releases.set([{ id: '1', name: 'v7.0.0-nightly', publishedAt: new Date() } as Release]);

        const result = findMajorMinorRelease('7.0');

        expect(result).toBeUndefined();
      });

      it('should return undefined when no matching release exists', () => {
        component.releases.set([{ id: '1', name: 'v8.0.0', publishedAt: new Date() } as Release]);

        const result = findMajorMinorRelease('7.0');

        expect(result).toBeUndefined();
      });
    });
  });
});
