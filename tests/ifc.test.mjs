import { inspectIfc, preflightIfc, renderIfcInspect, renderIfcPreflight } from '../lib/ifc21.js'
import { renderIfcPreview } from '../lib/preview.js'
import { compareGeometry } from '../lib/geometry-diff.js'

let checks = 0
function check(name, value) {
  checks += 1
  if (!value) throw new Error('failed: ' + name)
}

const ifc = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('demo.ifc','2026-01-01T00:00:00',('BIM'),('Org'),'pre','sys','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('guid-project',$,'Project',$,$,$,$,$,$);
#2=IFCSITE('guid-site',$,'Site',$,$,$,$,$,$,$,$,$,$,$);
#3=IFCBUILDING('guid-building',$,'Building',$,$,$,$,$,$,$,$,$);
#4=IFCBUILDINGSTOREY('guid-storey',$,'L1',$,$,$,$,$,$,3000.);
#5=IFCSPACE('guid-space',$,'Room 101',$,$,$,$,$,$);
#6=IFCWALL('guid-wall',$,'Wall 1',$,$,$,$,$,$);
#7=IFCCARTESIANPOINT((0.,0.,0.));
#8=IFCCARTESIANPOINT((10000.,5000.,3000.));
#9=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#10=IFCPROPERTYSET('guid-pset',$,'Pset',$,(#11));
#11=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('2h'),$);
#12=IFCRELAGGREGATES('guid-rel1',$,'Site->Building',$,#2,(#3));
#13=IFCRELAGGREGATES('guid-rel2',$,'Building->Storey',$,#3,(#4));
#14=IFCRELAGGREGATES('guid-rel3',$,'Storey->Space',$,#4,(#5));
#15=IFCRELCONTAINEDINSPATIALSTRUCTURE('guid-cont',$,'',$,(#6),#4);
#16=IFCBUILDINGSTOREY('guid-storey2',$,'L2',$,$,$,$,$,$,6000.);
#17=IFCRELDEFINESBYPROPERTIES('guid-relpset',$,'',$,(#6),#10);
ENDSEC;
END-ISO-10303-21;
`

const inspected = inspectIfc(ifc, 'demo.ifc')
check('ifc inspect', inspected.ok === true)
check('ifc schema', inspected.ifc.schema === 'IFC4')
check('ifc project', inspected.ifc.projects.length === 1 && inspected.ifc.projects[0].name === 'Project')
check('ifc spatial', inspected.ifc.buildings.length === 1 && inspected.ifc.storeys.length === 2 && inspected.ifc.spaces === 1)
check('ifc storey elevation', inspected.ifc.storeys[0].elevation === 3000 && inspected.ifc.storeys[1].elevation === 6000)
check('ifc element', inspected.ifc.elements.IFCWALL === 1 && inspected.ifc.elementCount === 1)
check('ifc classification', inspected.ifc.classification.architectural === 1)
check('ifc spatial tree', inspected.ifc.spatialTree.depth >= 4 && inspected.ifc.spatialTree.relations >= 3 && inspected.ifc.containedElements === 1)
check('ifc properties', inspected.ifc.properties.length === 1 && inspected.ifc.properties[0].values[0].value === '2h')
check('ifc property association', inspected.ifc.propertyAssociations.length === 1 && inspected.ifc.propertyAssociations[0].objectName === 'Wall 1' && inspected.ifc.propertyAssociations[0].sets.includes('Pset'))
check('ifc preview', renderIfcPreview(inspected.ifc).svg.includes('<svg') && renderIfcPreview(inspected.ifc).points === 2)
const meshA = { vertices: [0,0,0, 10,0,0, 0,10,0, 0,0,10], indices: [0,1,2, 0,1,3, 0,2,3, 1,2,3] }
const meshB = { vertices: [0,0,0, 10,0,0, 0,20,0, 0,0,10], indices: [0,1,2, 0,1,3, 0,2,3, 1,2,3] }
const geometryDiff = compareGeometry(meshA, meshB)
check('ifc geometry diff', geometryDiff.ok === true && geometryDiff.metrics.some((metric) => metric.key === 'sizeY' && metric.changed))
check('ifc elevations consistent', inspected.ifc.elevationConsistency.count === 2 && inspected.ifc.elevationConsistency.nonMonotonic === false)
check('ifc units', inspected.ifc.units.some((unit) => unit.includes('MILLI')))
check('ifc bounds', inspected.ifc.bounds.min[0] === 0 && inspected.ifc.bounds.max[0] === 10000)
check('ifc render', renderIfcInspect(inspected).includes('IFC4'))

const preflight = preflightIfc(inspected.ifc)
check('ifc preflight', preflight.ok === true && preflight.verdict === 'pass')
check('ifc preflight render', renderIfcPreflight(preflight).includes('IFC preflight'))
const empty = inspectIfc("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n")
check('ifc empty fail', empty.ok === true && preflightIfc(empty.ifc).verdict === 'fail')

console.log('ifc-hub: ' + String(checks) + ' checks passed')
